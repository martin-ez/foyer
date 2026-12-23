import { reset, runInDurableObject } from "cloudflare:test";
import { ConnectError } from "@connectrpc/connect";
import { newId } from "@foyer/shared/documents";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyInterval, keptCopies } from "../../src/backups";
import { fakeGoogle } from "../../src/fake-google";
import { theHousehold } from "../../src/household";
import { captureClient, sessionClient } from "../backend";
import { connectGoogle, work as workInTodays } from "../calendar-helpers";
import {
  change,
  convert,
  makeNote,
  makeSpace,
  moveIn,
  moveOut,
  openNewApp,
  type Person,
} from "../conversion/home";
import { backups, emptyBucket, keys, loadCopy, manifestOf, restore, rowsOf } from "../copies";
import { jpeg, lineCreate, runAlarm, theStore, itemCreate as writeItem } from "../documents/device";
import { Account, work } from "../documents/google";
import { closeApps, OpenApp } from "../documents/open-app";
import { itemCreate, strokeAdd } from "../sync-device";
import { askFor, moveToTheNewApp, refusalOf, take } from "./steps";

const minute = 60_000;
const day = 24 * 60 * minute;

const aheadOfRealAlarms = Date.UTC(2054, 11, 19, 1);
const firstCopyAt = Date.UTC(2054, 11, 20, 3);
const firstCopy = "documents/2054-12-20";
const secondCopy = "documents/2054-12-27";

let alex: Person;
let home: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: aheadOfRealAlarms });
  alex = await moveIn("member@example.com");
  home = await makeSpace(alex, "Home");
  await change(alex, itemCreate({ kind: ItemKind.TASK, spaceId: home, title: "Water the plants" }));
});

afterEach(async () => {
  moveOut();
  await closeApps();
  vi.restoreAllMocks();
  vi.useRealTimers();
  fakeGoogle.reset();
  await emptyBucket();
  await reset();
});

const bearer = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

const nameOf = async ({ token }: Person) =>
  (await sessionClient().getSession({}, bearer(token))).member?.name;

async function copyAt(at: number, name: string): Promise<void> {
  vi.setSystemTime(at);
  await work();
  if (!(await manifestOf(name))) throw new Error(`There's no finished copy ${name}.`);
}

async function write(person: Person, title: string): Promise<void> {
  const device = await openNewApp(person);
  expect(await device.make(writeItem(newId(), device.space("Home"), { title }))).toEqual([null]);
}

async function connectWithStandup(person: Person): Promise<Account> {
  await theStore().allowGoogleCalendar(true);
  const account = new Account(await openNewApp(person));
  await account.connect();
  const calendar = fakeGoogle.addOtherCalendar(person.memberId, "Work");
  fakeGoogle.addEvent(calendar, {
    summary: "Standup",
    start: { dateTime: "2054-12-22T09:00:00Z" },
    end: { dateTime: "2054-12-22T10:00:00Z" },
  });
  await theStore().showOtherCalendar(person.memberId, calendar);
  await work();
  return account;
}

const eventsInOtherCalendars = async (person: Person) =>
  [...(await openNewApp(person)).otherEvents.values()].map(({ title }) => title);

const titlesOn = ({ state }: OpenApp) => [...state.rows.item.values()].map(({ title }) => title);

const titlesFor = async (person: Person) =>
  [...(await openNewApp(person)).items.values()]
    .filter(({ space }) => !space)
    .map(({ title }) => title)
    .sort();

async function deleteEverythingButTheCopies(): Promise<void> {
  const kept = await Promise.all(
    (await keys()).map(async (key) => ({ key, file: await (await backups.get(key))?.bytes() })),
  );
  await reset();
  for (const { key, file } of kept) await backups.put(key, file ?? "");
}

const listed = async () => (await restore({ list: true })).json();

async function rollingBackDoes(
  store: ReturnType<typeof theStore> | ReturnType<typeof theHousehold>,
  undo: (kv: DurableObjectStorage["kv"]) => void,
): Promise<void> {
  await runInDurableObject(store as ReturnType<typeof theStore>, (_, { storage }) => {
    vi.spyOn(storage, "getBookmarkForTime").mockResolvedValue("then");
    vi.spyOn(storage, "onNextSessionRestoreBookmark").mockImplementation(async () => {
      undo(storage.kv);
      return "now";
    });
  });
}

describe("the new store's weekly copy", () => {
  it("starts at the first quiet hour after the switch, and again 7 days after", async () => {
    await convert();
    vi.setSystemTime(firstCopyAt - day);
    await work();
    const beforeTheSwitch = await keys("documents/");
    await moveToTheNewApp();

    vi.setSystemTime(firstCopyAt - minute);
    await work();
    const beforeTheHour = await keys("documents/");
    await copyAt(firstCopyAt, firstCopy);
    await copyAt(firstCopyAt + copyInterval, secondCopy);

    expect([...beforeTheSwitch, ...beforeTheHour]).toEqual([]);
    expect(await listed()).toEqual({ copies: [secondCopy, firstCopy], hasSwitched: true });
  });

  it("stops once the household goes back, and starts again when it switches again", async () => {
    await moveToTheNewApp();
    await copyAt(firstCopyAt, firstCopy);
    await take("go-back");

    vi.setSystemTime(firstCopyAt + copyInterval);
    await work();
    await moveToTheNewApp();
    await work();
    const beforeTheHour = await keys(secondCopy);
    await copyAt(firstCopyAt + copyInterval + day, "documents/2054-12-28");

    expect(beforeTheHour).toEqual([]);
  });

  it(`keeps the last ${keptCopies}, and never touches the copies of today's store`, async () => {
    const todays = ["2054-10-04/manifest.json", "2054-12-13/manifest.json"];
    const earlier = ["2054-11-22", "2054-11-29", "2054-12-06", "2054-12-13"].map(
      (date) => `documents/${date}`,
    );
    for (const key of todays) await backups.put(key, "{}");
    for (const name of earlier) await backups.put(`${name}/manifest.json`, "{}");
    await moveToTheNewApp();

    await copyAt(firstCopyAt, firstCopy);
    await work();

    expect(await listed()).toMatchObject({ copies: [firstCopy, ...earlier.slice(1).reverse()] });
    expect((await keys()).filter((key) => !key.startsWith("documents/"))).toEqual(
      expect.arrayContaining(todays),
    );
  });

  it("leaves out Google's tokens and the events of other calendars", async () => {
    await moveToTheNewApp();
    await connectWithStandup(alex);
    expect(await eventsInOtherCalendars(alex)).toEqual(["Standup"]);

    await copyAt(firstCopyAt, firstCopy);

    expect(await rowsOf(firstCopy, "google_connections")).toMatchObject([
      { refresh_token: "", access_token: null, access_token_expires_at: null },
    ]);
    expect(await rowsOf(firstCopy, "other_calendars")).toMatchObject([{ name: "Work" }]);
    for (const key of await keys(`${firstCopy}/`)) {
      const text = await (await backups.get(key))?.text();
      expect(text).not.toMatch(/fake-refresh|Standup/);
    }
  });

  it("is made of the store in use when the owner asks for one", async () => {
    const copyNow = async () => {
      const started = await (await askFor({ step: "copy", start: true })).json();
      for (let runs = 0; runs < 100; runs++) {
        const asked = await (await askFor({ step: "copy" })).json<{ done?: string }>();
        if (asked.done) return { started, name: asked.done };
        await runInDurableObject(theHousehold(), (household) => household.alarm());
        await work();
      }
      throw new Error("The copy didn't finish.");
    };

    const before = await copyNow();
    await moveToTheNewApp();
    const after = await copyNow();

    expect(before.name).toBe("2054-12-19");
    expect(after).toEqual({
      started: { copying: "documents/2054-12-19" },
      name: "documents/2054-12-19",
    });
  });
});

describe("loading a copy after the switch", () => {
  it("replaces what everyone wrote since, on devices that are open too", async () => {
    await moveToTheNewApp();
    const app = await OpenApp.open(alex);
    await copyAt(firstCopyAt, firstCopy);
    const copied = (await openNewApp(alex)).holds();
    await write(alex, "Weed");
    await app.shows(() => expect(titlesOn(app)).toContain("Weed"));

    await loadCopy(firstCopy);
    app.sync.tryNow();

    await app.shows(() => expect(titlesOn(app)).not.toContain("Weed"));
    await app.shows(() => expect(titlesOn(app)).toContain("Water the plants"));
    expect((await openNewApp(alex)).holds()).toEqual(copied);
    await write(alex, "Prune");
    await app.shows(() => expect(titlesOn(app)).toContain("Prune"));
  });

  it("reaches a device that was offline, however much was written before it's back", async () => {
    await moveToTheNewApp();
    const app = await OpenApp.open(alex);
    await copyAt(firstCopyAt, firstCopy);
    await write(alex, "Weed");
    await app.shows(() => expect(titlesOn(app)).toContain("Weed"));
    app.goOffline();

    await loadCopy(firstCopy);
    const since = ["Prune", "Sow", "Rake", "Mow"];
    for (const title of since) await write(alex, title);
    app.goOnline();

    await app.shows(() => expect(titlesOn(app)).toEqual(expect.arrayContaining(since)));
    expect(titlesOn(app)).not.toContain("Weed");
  });

  it("has what was written while the copy was being made", async () => {
    await moveToTheNewApp();
    vi.setSystemTime(firstCopyAt);
    while ((await keys(`${firstCopy}/household/`)).length === 0) await runAlarm();
    await write(alex, "Weed");
    await copyAt(firstCopyAt, firstCopy);

    await loadCopy(firstCopy);

    expect(await titlesFor(alex)).toEqual(["Water the plants", "Weed"]);
  });

  it("brings back pictures and drawings as they were", async () => {
    const { noteId, pageId } = await makeNote(alex, home, "Planting");
    await change(alex, strokeAdd({ pageId }));
    await moveToTheNewApp();
    const files = { picture: jpeg(1600, 1200, 300_000), thumbnail: jpeg(512, 384, 400) };
    const picture = { pictureId: newId(), width: 1600, height: 1200 };
    const device = await openNewApp(alex);
    await device.make(lineCreate(newId(), noteId, "", { kind: LineKind.PICTURE, picture }));
    await theStore().keepPicture(alex.memberId, { pictureId: picture.pictureId, ...files });
    const ink = await device.ink(noteId);
    await copyAt(firstCopyAt, firstCopy);

    await loadCopy(firstCopy);

    const stored = (file: "picture" | "thumbnail") =>
      theStore().picture(alex.memberId, picture.pictureId, file);
    expect(await stored("picture")).toEqual(files.picture);
    expect(await stored("thumbnail")).toEqual(files.thumbnail);
    expect(ink.strokes).toHaveLength(1);
    expect(await device.ink(noteId)).toEqual(ink);
  });

  it("keeps everyone signed in, and refuses everything while it loads", async () => {
    const { key } = await captureClient().makeKey({}, bearer(alex.token));
    await moveToTheNewApp();
    const app = await OpenApp.open(alex);
    await copyAt(firstCopyAt, firstCopy);

    await restore({ copy: firstCopy });
    app.sync.tryNow();
    const calls = await Promise.all(
      [
        sessionClient().getSession({}, bearer(alex.token)),
        captureClient().capture({ title: "Buy milk" }, bearer(key)),
        theStore().pull(alex.memberId, new Uint8Array()),
      ].map((call) =>
        call.then(
          () => "answered",
          (error) => ConnectError.from(error).message,
        ),
      ),
    );
    expect(calls).not.toContain("answered");
    expect(app.state.connection).not.toBe("open");
    for (const step of ["google", "go-back"]) {
      expect(await refusalOf(step)).toContain("A copy is being loaded");
    }

    await loadCopy(firstCopy);
    app.sync.tryNow();
    await app.shows(({ connection }) => expect(connection).toBe("open"));
    expect(app.ended).toBe(false);
    expect(await nameOf(alex)).toBe("member");
    await captureClient().capture({ title: "Buy milk" }, bearer(key));
    expect(await titlesFor(alex)).toContain("Buy milk");
    expect((await take("go-back")).switchedAt).toBe(null);
  });

  it("asks members to connect Google again, and then shows their calendars again", async () => {
    await moveToTheNewApp();
    const account = await connectWithStandup(alex);
    await copyAt(firstCopyAt, firstCopy);
    const calendar = account.calendarId;

    await loadCopy(firstCopy);
    const restored = await openNewApp(alex);
    await account.connect();

    expect([...restored.googleConnections.values()].map(({ state }) => state)).toEqual([
      GoogleConnectionState.NEEDS_CONNECTING_AGAIN,
    ]);
    expect(account.calendarId).toBe(calendar);
    expect(await eventsInOtherCalendars(alex)).toEqual(["Standup"]);
  });

  it("leaves the calendar of whoever hasn't connected Google again, when going back", async () => {
    const sam = await moveIn("housemate@example.com");
    for (const { token } of [alex, sam]) await connectGoogle(token);
    await workInTodays();
    await moveToTheNewApp();
    await take("google");
    await copyAt(firstCopyAt, firstCopy);
    const account = new Account(await openNewApp(alex), "dev:member@example.com");

    await loadCopy(firstCopy);
    await account.connect();
    const restored = (await take("status")).google;
    const { google: after } = await take("go-back");
    await work();

    expect(restored).toMatchObject({ on: true, people: 2, toConnectAgain: 1 });
    expect(after).toMatchObject({ on: false, people: 0, calendarsToDelete: 1 });
    expect((await take("status")).google.calendarsToDelete).toBe(0);
    const left = [...fakeGoogle.calendars.values()].filter(({ name }) => name === "Foyer");
    expect(left.map(({ subject }) => subject)).toEqual(["dev:housemate@example.com"]);
  });

  it("runs the storage changes newer than the copy's", async () => {
    await moveToTheNewApp();
    await copyAt(firstCopyAt, firstCopy);
    const manifest = await manifestOf(firstCopy);
    const { sign_ins, sessions, capture_keys, ...tables } = manifest?.tables ?? {};
    const older = { ...manifest, tables, migration: (manifest?.migration ?? 0) - 1 };
    await backups.put(`${firstCopy}/manifest.json`, JSON.stringify(older));

    await loadCopy(firstCopy);

    expect([sign_ins, sessions]).toEqual([1, 1]);
    const again = await moveIn("member@example.com");
    expect(await nameOf(again)).toBe("member");
  });

  it("makes no copy while it loads, and goes on making them after", async () => {
    await moveToTheNewApp();
    await copyAt(firstCopyAt, firstCopy);

    await restore({ copy: firstCopy });
    vi.setSystemTime(firstCopyAt + copyInterval);
    await runInDurableObject(theStore(), (store) => store.alarm());
    const whileLoading = await keys(secondCopy);
    await loadCopy(firstCopy);
    await copyAt(firstCopyAt + copyInterval, secondCopy);

    expect(whileLoading).toEqual([]);
  });

  it("starts a half-made copy again, so that it holds only what was loaded", async () => {
    await moveToTheNewApp();
    await copyAt(firstCopyAt, firstCopy);
    await write(alex, "Weed");
    await askFor({ step: "copy", start: true });
    while ((await keys(`${firstCopy}-2/items/`)).length === 0) await runAlarm();

    await loadCopy(firstCopy);
    await copyAt(firstCopyAt, `${firstCopy}-2`);

    const titles = (await rowsOf(`${firstCopy}-2`, "items")).map(({ title }) => title);
    expect(titles).toContain("Water the plants");
    expect(titles).not.toContain("Weed");
  });

  it("only ever loads a copy of the store in use", async () => {
    await backups.put("2054-12-13/manifest.json", "{}");
    const early = await restore({ copy: firstCopy });
    await moveToTheNewApp();
    await copyAt(firstCopyAt, firstCopy);

    const todays = await restore({ copy: "2054-12-13" });
    await take("go-back");
    const newOnes = await restore({ copy: firstCopy });

    for (const { status } of [early, todays, newOnes]) expect(status).toBe(400);
    expect(await todays.text()).toContain(
      `The finished copies of the store it uses are ${firstCopy}.`,
    );
    expect(await listed()).toMatchObject({ copies: ["2054-12-13"], hasSwitched: false });
  });

  it("brings back a household that was deleted, once someone new to it has switched", async () => {
    await moveToTheNewApp();
    await copyAt(firstCopyAt, firstCopy);
    const copied = (await openNewApp(alex)).holds();
    moveOut();
    await deleteEverythingButTheCopies();

    const { memberId: strangerId } = await moveIn("member@example.com");
    await moveToTheNewApp();
    await loadCopy(firstCopy);

    expect((await openNewApp(alex)).holds()).toEqual(copied);
    expect(copied.members.map(([id]) => id)).not.toContain(strangerId);
    expect(await nameOf(alex)).toBe("member");
  });
});

describe("rolling back after the switch", () => {
  const at = (time: number) => ({ at: new Date(time).toISOString() });

  it("only goes back to a moment since the switch", async () => {
    await moveToTheNewApp();
    vi.setSystemTime(aheadOfRealAlarms + day);

    const refused = await restore(at(aheadOfRealAlarms - minute));

    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain("The household has used the new app since 2054-12-19");
    expect((await take("status")).switchedAt).toBe(aheadOfRealAlarms);
  });

  it("rolls the new store back, and has devices download it again", async () => {
    await moveToTheNewApp();
    vi.setSystemTime(aheadOfRealAlarms + day);
    const app = await OpenApp.open(alex);
    const rolledBack: string[] = [];
    await rollingBackDoes(theStore(), () => rolledBack.push("new"));
    await rollingBackDoes(theHousehold(), () => rolledBack.push("today's"));

    const answer = await restore(at(aheadOfRealAlarms + 60 * minute));
    app.sync.tryNow();

    expect(await answer.json()).toEqual({ done: true, generation: expect.stringMatching(/\S/) });
    expect(rolledBack).toEqual(["new"]);
    expect((await take("status")).switchedAt).toBe(aheadOfRealAlarms);
    await app.shows(({ connection }) => expect(connection).toBe("open"));
  });

  it("leaves today's store as frozen as it was before the switch", async () => {
    await take("freeze");
    vi.setSystemTime(aheadOfRealAlarms + day);
    await rollingBackDoes(theHousehold(), (kv) => kv.delete("frozen"));

    const answer = await restore(at(aheadOfRealAlarms - minute));

    expect(answer.status).toBe(200);
    expect((await take("status")).frozenAt).toBe(aheadOfRealAlarms);
  });
});
