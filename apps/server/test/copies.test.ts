import { reset, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { Code, ConnectError } from "@connectrpc/connect";
import { newId } from "@foyer/shared";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chunkLimits, copyInterval, copyRetryDelay, keptCopies, tablesIn } from "../src/backups";
import { Documents } from "../src/documents";
import { fakeGoogle } from "../src/fake-google";
import { captureClient, sessionClient } from "./backend";
import {
  askForCopy,
  backups,
  emptyBucket,
  keys,
  linesOf,
  loadCopy,
  manifestOf,
  restore,
  rowsOf,
} from "./copies";
import { Device, itemCreate, jpeg, lineCreate, makeSpace, runAlarm, theStore } from "./device";
import { Account, work } from "./google";
import { closeApps, OpenApp, type SignedIn, signIn } from "./open-app";
import { drawnOn, lastStorageChangeWithInk } from "./stored-ink";

const minute = 60_000;
const day = 24 * 60 * minute;

const aheadOfRealAlarms = Date.UTC(2054, 11, 19, 12);
const firstCopyAt = Date.UTC(2054, 11, 20, 3);
const firstCopy = "documents/2054-12-20";
const secondCopy = "documents/2054-12-27";
const lastStorageChangeBeforeGoogleForAll = 6;

let alex: SignedIn;
let home: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: aheadOfRealAlarms });
  ({ alex, home } = await moveIn());
});

afterEach(async () => {
  await closeApps();
  vi.restoreAllMocks();
  vi.useRealTimers();
  fakeGoogle.reset();
  await emptyBucket();
  await reset();
});

async function moveIn(): Promise<{ alex: SignedIn; home: string }> {
  const alex = await signIn("member@example.com");
  const home = await makeSpace(await deviceOf(alex), "Home");
  await write(alex, home, "Water the plants");
  return { alex, home };
}

async function deviceOf({ memberId }: SignedIn): Promise<Device> {
  const device = new Device(memberId);
  await device.sync();
  return device;
}

async function write(person: SignedIn, spaceId: string, title: string): Promise<void> {
  const device = await deviceOf(person);
  expect(await device.make(itemCreate(newId(), spaceId, { title }))).toEqual([null]);
}

const bearer = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

const nameOf = async ({ token }: SignedIn) =>
  (await sessionClient().getSession({}, bearer(token))).member?.name;

async function copyAt(at: number, name: string): Promise<void> {
  vi.setSystemTime(at);
  await work();
  if (!(await manifestOf(name))) throw new Error(`There's no finished copy ${name}.`);
}

async function runAlarmNow(): Promise<void> {
  await runInDurableObject(theStore(), (store) => store.alarm());
}

const titlesOn = ({ state }: OpenApp) =>
  [...state.rows.item.values()]
    .filter(({ space, habit }) => !space && !habit)
    .map(({ title }) => title);

const titlesFor = async (person: SignedIn) =>
  [...(await deviceOf(person)).items.values()]
    .filter(({ space, habit }) => !space && !habit)
    .map(({ title }) => title)
    .sort();

async function connectWithStandup(person: SignedIn): Promise<Account> {
  const account = new Account(await deviceOf(person));
  await account.connect({ timeZone: "UTC" });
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

const eventsInOtherCalendars = async (person: SignedIn) =>
  [...(await deviceOf(person)).otherEvents.values()].map(({ title }) => title);

async function addPicture(files: { picture: Uint8Array; thumbnail: Uint8Array }) {
  const picture = { pictureId: newId(), width: 1600, height: 1200 };
  const line = lineCreate(newId(), home, "", { kind: LineKind.PICTURE, picture });
  expect(await new Device(alex.memberId).make(line)).toEqual([null]);
  const upload = { pictureId: picture.pictureId, ...files };
  expect(await theStore().keepPicture(alex.memberId, upload)).toBe("uploaded");
  return picture.pictureId;
}

async function listed(): Promise<string[]> {
  return (await (await restore({ list: true })).json<{ copies: string[] }>()).copies;
}

async function deleteEverythingButTheCopies(): Promise<void> {
  const kept = await Promise.all(
    (await keys()).map(async (key) => ({ key, file: await (await backups.get(key))?.bytes() })),
  );
  await reset();
  for (const { key, file } of kept) await backups.put(key, file ?? "");
}

function onABackendWith<T>(
  settings: { COPIES?: R2Bucket; HOLDS_COPY?: string },
  ask: (store: Documents) => Promise<T>,
): Promise<T> {
  return runInDurableObject(theStore(), (_, state) =>
    ask(new Documents(state, { ...env, BACKUPS: undefined, ...settings } as unknown as Env)),
  );
}

const onAPreview = <T>(ask: (store: Documents) => Promise<T>) =>
  onABackendWith({ COPIES: backups, HOLDS_COPY: "1" }, ask);

describe("the household's weekly copy", () => {
  it("starts at the first quiet hour, and again 7 days after", async () => {
    vi.setSystemTime(firstCopyAt - minute);
    await work();
    const beforeTheHour = await keys();
    await copyAt(firstCopyAt, firstCopy);
    vi.setSystemTime(firstCopyAt + copyInterval - minute);
    await work();
    const beforeTheNext = await listed();
    await copyAt(firstCopyAt + copyInterval, secondCopy);

    expect(beforeTheHour).toEqual([]);
    expect(beforeTheNext).toEqual([firstCopy]);
    expect(await listed()).toEqual([secondCopy, firstCopy]);
  });

  it("starts at the quiet hour where the first member to connect Google is", async () => {
    await new Account(await deviceOf(alex)).connect({ timeZone: "America/New_York" });
    await theStore().startCopy();
    await work();

    await copyAt(Date.UTC(2054, 11, 26, 8), "documents/2054-12-26");
  });

  it("writes each table in chunks across the alarm's runs, and its manifest last", async () => {
    const texts = Array.from({ length: chunkLimits.rows + 20 }, (_, index) => `Line ${index}`);
    const device = await deviceOf(alex);
    await device.make(...texts.map((text) => lineCreate(newId(), home, text)));
    vi.setSystemTime(firstCopyAt);

    await runAlarmNow();
    const afterOneRun = await keys(`${firstCopy}/`);
    await copyAt(firstCopyAt, firstCopy);

    expect(afterOneRun).toHaveLength(1);
    expect(afterOneRun[0]).toMatch(/\.jsonl$/);
    const manifest = await manifestOf(firstCopy);
    expect(manifest?.startedAt).toBe(new Date(firstCopyAt).toISOString());
    expect(manifest?.tables).toMatchObject({ lines: 2, members: 1, sign_ins: 1 });
    expect(await linesOf(`${firstCopy}/lines/1.jsonl`)).toHaveLength(chunkLimits.rows);
    expect((await rowsOf(firstCopy, "lines")).map(({ text }) => text)).toEqual(
      expect.arrayContaining(texts),
    );
  });

  it("keeps each picture as a file of its own, and its chunks small", async () => {
    const files = { picture: jpeg(1600, 1200, 300_000), thumbnail: jpeg(512, 384, 45_000) };
    for (let added = 0; added < 12; added++) await addPicture(files);

    await copyAt(firstCopyAt, firstCopy);

    const { objects } = await backups.list({ prefix: `${firstCopy}/` });
    const sizes = objects.filter(({ key }) => key.endsWith(".jsonl")).map(({ size }) => size);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(chunkLimits.bytes);
    expect((await manifestOf(firstCopy))?.tables.pictures).toBeGreaterThan(1);
    const [first] = await keys(`${firstCopy}/files/`);
    expect(await keys(`${firstCopy}/files/`)).toHaveLength(12);
    expect(await (await backups.get(first ?? ""))?.bytes()).toEqual(files.picture);
  });

  it(`keeps the last ${keptCopies} with their files, and deletes older and unfinished ones`, async () => {
    const older = ["2054-11-22", "2054-11-29", "2054-12-06", "2054-12-13"].map(
      (date) => `documents/${date}`,
    );
    for (const name of older) {
      await backups.put(`${name}/files/pictures/1`, "a picture");
      await backups.put(`${name}/manifest.json`, "{}");
    }
    await backups.put("documents/2054-12-16/items/1.jsonl", "{}\n");

    await copyAt(firstCopyAt, firstCopy);
    await work();

    expect(await listed()).toEqual([firstCopy, ...older.slice(1).reverse()]);
    expect(await keys("documents/2054-11-22/")).toEqual([]);
    expect(await keys("documents/2054-12-16/")).toEqual([]);
    expect(await keys("documents/2054-11-29/files/")).toHaveLength(1);
  });

  it("leaves alone, and can't load, what's in the bucket outside its folder", async () => {
    const others = ["2054-10-04/manifest.json", "2054-12-13/manifest.json"];
    for (const key of others) await backups.put(key, "{}");

    await copyAt(firstCopyAt, firstCopy);
    await work();
    const refused = await restore({ copy: "2054-12-13" });

    expect((await keys()).filter((key) => !key.startsWith("documents/"))).toEqual(others);
    expect(await listed()).toEqual([firstCopy]);
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain(`Its finished copies are ${firstCopy}.`);
  });

  it("leaves out Google's tokens and the events of other calendars", async () => {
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

  it("leaves out Google's tokens that are still to be given up", async () => {
    await new Account(await deviceOf(alex)).connect({ timeZone: "UTC" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    fakeGoogle.down = true;
    await theStore().turnOffGoogle(alex.memberId);

    await copyAt(firstCopyAt, firstCopy);

    expect(fakeGoogle.hasAccess(alex.memberId)).toBe(true);
    for (const key of await keys(`${firstCopy}/`)) {
      expect(await (await backups.get(key))?.text()).not.toContain("fake-refresh");
    }
  });

  it("tries a step that fails again 15 minutes later", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(backups, "put").mockRejectedValueOnce(new Error("R2 can't be reached."));
    vi.setSystemTime(firstCopyAt);

    await runAlarmNow();
    await runAlarmNow();
    const whileWaiting = await keys();
    await copyAt(firstCopyAt + copyRetryDelay, firstCopy);

    expect(whileWaiting).toEqual([]);
  });

  it("is never made by a preview, which can only load the household's", async () => {
    vi.setSystemTime(firstCopyAt);

    await onAPreview(async (preview) => {
      for (let run = 0; run < 5; run++) await preview.alarm();
    });

    expect(await keys()).toEqual([]);
  });
});

describe("a copy the owner asks for", () => {
  const ask = async (body: unknown) => (await askForCopy(body)).json<{ done?: string }>();

  async function copyNow() {
    const started = await ask({ start: true });
    await work();
    return { started, finished: await ask({}) };
  }

  it("is made at once, and numbered when there's one from that day", async () => {
    const first = await copyNow();
    await write(alex, home, "Weed");
    const second = await copyNow();
    await loadCopy("documents/2054-12-19");

    expect(first).toEqual({
      started: { copying: "documents/2054-12-19" },
      finished: { done: "documents/2054-12-19" },
    });
    expect(second.finished).toEqual({ done: "documents/2054-12-19-2" });
    expect(await listed()).toEqual(["documents/2054-12-19-2", "documents/2054-12-19"]);
    expect(await titlesFor(alex)).toEqual(["Water the plants"]);
  });

  it("says when none was asked for", async () => {
    const answer = await askForCopy({});

    expect(answer.status).toBe(409);
    expect(await answer.text()).toBe("No copy was asked for.");
  });

  it("isn't made on a backend without a bucket", async () => {
    const answer = await onABackendWith({}, (store) => store.startCopy());

    expect(answer).toEqual({ problem: "This backend makes no copies." });
  });
});

describe.each([
  ["asking for a copy", askForCopy],
  ["restoring", restore],
])("%s", (_, ask) => {
  it("is refused unless the Worker has a restore token, and it's sent in a POST", async () => {
    const body = { start: true, copy: firstCopy };
    const answers = await Promise.all([
      ask(body, { secret: "" }),
      ask(body, { token: "" }),
      ask(body, { token: "not-the-token" }),
      ask(body, { method: "GET" }),
      ask(body, { text: "copy it" }),
    ]);

    expect(answers.map(({ status }) => status)).toEqual([403, 401, 401, 405, 400]);
  });
});

describe("loading a copy", () => {
  it("replaces what everyone wrote since, on devices that are open too", async () => {
    const app = await OpenApp.open(alex);
    await copyAt(firstCopyAt, firstCopy);
    const copied = (await deviceOf(alex)).holds();
    await write(alex, home, "Weed");
    await app.shows(() => expect(titlesOn(app)).toContain("Weed"));

    await loadCopy(firstCopy);
    app.sync.tryNow();

    await app.shows(() => expect(titlesOn(app)).toEqual(["Water the plants"]));
    expect((await deviceOf(alex)).holds()).toEqual(copied);
    await write(alex, home, "Prune");
    await app.shows(() => expect(titlesOn(app)).toContain("Prune"));
  });

  it("reaches a device that was offline, however much was written before it's back", async () => {
    const app = await OpenApp.open(alex);
    await copyAt(firstCopyAt, firstCopy);
    await write(alex, home, "Weed");
    await app.shows(() => expect(titlesOn(app)).toContain("Weed"));
    app.goOffline();

    await loadCopy(firstCopy);
    const since = ["Prune", "Sow", "Rake", "Mow"];
    for (const title of since) await write(alex, home, title);
    app.goOnline();

    await app.shows(() => expect(titlesOn(app)).toEqual(expect.arrayContaining(since)));
    expect(titlesOn(app)).not.toContain("Weed");
  });

  it("has what was written while the copy was being made", async () => {
    vi.setSystemTime(firstCopyAt);
    while ((await keys(`${firstCopy}/household/`)).length === 0) await runAlarm();
    await write(alex, home, "Weed");
    await copyAt(firstCopyAt, firstCopy);

    await loadCopy(firstCopy);

    expect(await titlesFor(alex)).toEqual(["Water the plants", "Weed"]);
  });

  it("brings back pictures as they were", async () => {
    const files = { picture: jpeg(1600, 1200, 300_000), thumbnail: jpeg(512, 384, 400) };
    const pictureId = await addPicture(files);
    await copyAt(firstCopyAt, firstCopy);

    await loadCopy(firstCopy);

    const stored = (file: "picture" | "thumbnail") =>
      theStore().picture(alex.memberId, pictureId, file);
    expect(await stored("picture")).toEqual(files.picture);
    expect(await stored("thumbnail")).toEqual(files.thumbnail);
  });

  it("keeps everyone signed in, and refuses everything while it loads", async () => {
    const { key } = await captureClient().makeKey({}, bearer(alex.token));
    const app = await OpenApp.open(alex);
    await copyAt(firstCopyAt, firstCopy);

    await restore({ copy: firstCopy });
    app.sync.tryNow();
    const calls = await Promise.all(
      [
        sessionClient().getSession({}, bearer(alex.token)),
        captureClient().makeKey({}, bearer(alex.token)),
        captureClient().capture({ title: "Buy milk" }, bearer(key)),
        askForCopy({ start: true }),
      ].map((call) =>
        call.then(
          () => null,
          (error) => ConnectError.from(error).code,
        ),
      ),
    );
    expect(calls).not.toContain(null);
    expect(calls).not.toContain(Code.Unauthenticated);
    expect(app.state.connection).not.toBe("open");

    await loadCopy(firstCopy);
    app.sync.tryNow();
    await app.shows(({ connection }) => expect(connection).toBe("open"));
    expect(app.ended).toBe(false);
    expect(await nameOf(alex)).toBe("member");
    await captureClient().capture({ title: "Buy milk" }, bearer(key));
    expect(await titlesFor(alex)).toContain("Buy milk");
  });

  it("asks members to connect Google again, and then shows their calendars again", async () => {
    const account = await connectWithStandup(alex);
    await copyAt(firstCopyAt, firstCopy);
    const calendar = account.calendarId;

    await loadCopy(firstCopy);
    const restored = await deviceOf(alex);
    await account.connect({ timeZone: "UTC" });

    expect([...restored.googleConnections.values()].map(({ state }) => state)).toEqual([
      GoogleConnectionState.NEEDS_CONNECTING_AGAIN,
    ]);
    expect(account.calendarId).toBe(calendar);
    expect(await eventsInOtherCalendars(alex)).toEqual(["Standup"]);
  });

  it("still gives up the access to Google that was waiting to be", async () => {
    await copyAt(firstCopyAt, firstCopy);
    await new Account(await deviceOf(alex)).connect({ timeZone: "UTC" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    fakeGoogle.down = true;
    await theStore().turnOffGoogle(alex.memberId);

    await loadCopy(firstCopy);
    const whileDown = fakeGoogle.hasAccess(alex.memberId);
    fakeGoogle.down = false;
    vi.setSystemTime(Date.now() + 2 * 60 * minute);
    await work();

    expect(whileDown).toBe(true);
    expect(fakeGoogle.hasAccess(alex.memberId)).toBe(false);
  });

  it("runs the storage changes newer than the copy's", async () => {
    await copyAt(firstCopyAt, firstCopy);
    const manifest = await manifestOf(firstCopy);
    const [household] = await linesOf(`${firstCopy}/household/1.jsonl`);
    const older = { ...manifest, migration: lastStorageChangeBeforeGoogleForAll };
    await backups.put(`${firstCopy}/manifest.json`, JSON.stringify(older));
    await backups.put(
      `${firstCopy}/household/1.jsonl`,
      JSON.stringify({ ...household, google_calendar: 0 }),
    );

    await loadCopy(firstCopy);

    expect((await deviceOf(alex)).household?.googleCalendar).toBe(true);
  });

  it("erases the ink of a copy made while it was kept, with a note that had nothing else", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    await write(alex, home, "");
    await copyAt(firstCopyAt, firstCopy);
    const items = await rowsOf(firstCopy, "items");
    const notes = items.filter(({ parent_id }) => !parent_id || parent_id === home);
    const itemId = String(
      notes.find(({ title, parent_id }) => parent_id === home && title === "")?.id,
    );
    const { drawing, stroke } = drawnOn({ spaceId: home, itemId });
    const manifest = await manifestOf(firstCopy);
    const tables = { ...manifest?.tables, items: 1, drawings: 1, strokes: 1 };
    const older = { ...manifest, tables, migration: lastStorageChangeWithInk };
    const samples = btoa(String.fromCharCode(...new Uint8Array(stroke.samples)));
    await backups.put(`${firstCopy}/manifest.json`, JSON.stringify(older));
    await backups.put(
      `${firstCopy}/items/1.jsonl`,
      notes.map((row) => JSON.stringify(row)).join("\n"),
    );
    await backups.put(`${firstCopy}/drawings/1.jsonl`, JSON.stringify(drawing));
    await backups.put(`${firstCopy}/strokes/1.jsonl`, JSON.stringify({ ...stroke, samples }));

    await loadCopy(firstCopy);

    expect(await titlesFor(alex)).toEqual(["Water the plants"]);
    const kept = await runInDurableObject(theStore(), (_, { storage: { sql } }) => tablesIn(sql));
    expect(kept).not.toContain("drawings");
  });

  it("is refused for a copy made by newer code", async () => {
    await copyAt(firstCopyAt, firstCopy);
    const manifest = await manifestOf(firstCopy);
    const newer = { ...manifest, migration: (manifest?.migration ?? 0) + 1 };
    await backups.put(`${firstCopy}/manifest.json`, JSON.stringify(newer));

    const refused = await restore({ copy: firstCopy });

    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain("made by newer code");
    expect(await titlesFor(alex)).toEqual(["Water the plants"]);
  });

  it("says which of the copy's files is missing", async () => {
    await addPicture({ picture: jpeg(1600, 1200, 300_000), thumbnail: jpeg(512, 384) });
    await copyAt(firstCopyAt, firstCopy);
    const [file] = await keys(`${firstCopy}/files/`);
    await backups.delete(file ?? "");

    await expect(loadCopy(firstCopy)).rejects.toThrow(`The copy is missing ${file}.`);
  });

  it("makes no copy while it loads, and goes on making them after", async () => {
    await copyAt(firstCopyAt, firstCopy);

    await restore({ copy: firstCopy });
    vi.setSystemTime(firstCopyAt + copyInterval);
    await runAlarmNow();
    const whileLoading = await keys(secondCopy);
    await loadCopy(firstCopy);
    await copyAt(firstCopyAt + copyInterval, secondCopy);

    expect(whileLoading).toEqual([]);
  });

  it("starts a half-made copy again, so that it holds only what was loaded", async () => {
    await copyAt(firstCopyAt, firstCopy);
    await write(alex, home, "Weed");
    await askForCopy({ start: true });
    while ((await keys(`${firstCopy}-2/items/`)).length === 0) await runAlarm();

    await loadCopy(firstCopy);
    await copyAt(firstCopyAt, `${firstCopy}-2`);

    const titles = (await rowsOf(`${firstCopy}-2`, "items")).map(({ title }) => title);
    expect(titles).toContain("Water the plants");
    expect(titles).not.toContain("Weed");
  });

  it("brings back a household that was deleted, once someone signs in to a new one", async () => {
    await copyAt(firstCopyAt, firstCopy);
    const copied = (await deviceOf(alex)).holds();
    await deleteEverythingButTheCopies();

    const stranger = await moveIn();
    await loadCopy(firstCopy);

    expect((await deviceOf(alex)).holds()).toEqual(copied);
    expect(copied.members.map(([id]) => id)).not.toContain(stranger.alex.memberId);
    expect(await nameOf(alex)).toBe("member");
  });

  it("works in a preview, and leaves the household's copies as they are", async () => {
    await copyAt(firstCopyAt, firstCopy);
    const copies = await keys();
    await write(alex, home, "Weed");

    await onAPreview(async (preview) => {
      expect(await preview.copies()).toEqual([firstCopy]);
      for (;;) {
        const step = await preview.loadCopy(firstCopy);
        if ("problem" in step) throw new Error(step.problem);
        if (step.done) break;
      }
    });

    expect(await titlesFor(alex)).toEqual(["Water the plants"]);
    expect(await keys()).toEqual(copies);
  });

  it.each([
    ["without a bucket", {}],
    ["on a preview that wasn't deployed to hold one", { COPIES: backups, HOLDS_COPY: "0" }],
  ])("has no copies to list or load %s", async (_, settings) => {
    await backups.put(`${firstCopy}/manifest.json`, "{}");

    const answers = await onABackendWith(settings, async (store) => ({
      copies: await store.copies(),
      step: await store.loadCopy(firstCopy),
    }));

    expect(answers).toEqual({
      copies: [],
      step: { problem: "This backend has no copies to load." },
    });
  });
});

describe("rolling back", () => {
  const at = (time: number) => ({ at: new Date(time).toISOString() });

  it.each([
    ["hasn't passed", () => at(aheadOfRealAlarms + minute)],
    ["is more than 30 days ago", () => at(aheadOfRealAlarms - 31 * day)],
    ["isn't a time", () => ({ at: "last tuesday" })],
    ["isn't given", () => ({ when: "yesterday" })],
  ])("is refused to a moment that %s", async (_, body) => {
    expect((await restore(body())).status).toBe(400);
  });

  it("goes back to the moment, and has devices download everything again", async () => {
    const app = await OpenApp.open(alex);
    vi.setSystemTime(aheadOfRealAlarms + day);
    const askedFor: number[] = [];
    await runInDurableObject(theStore(), (_, { storage }) => {
      vi.spyOn(storage, "getBookmarkForTime").mockImplementation(async (time) => {
        askedFor.push(Number(time));
        return "then";
      });
      vi.spyOn(storage, "onNextSessionRestoreBookmark").mockResolvedValue("now");
    });

    const answer = await restore(at(aheadOfRealAlarms + minute));
    app.sync.tryNow();

    expect(await answer.json()).toEqual({ done: true, generation: expect.stringMatching(/\S/) });
    expect(askedFor).toEqual([aheadOfRealAlarms + minute]);
    await app.shows(({ connection }) => {
      expect(connection).toBe("open");
      expect(titlesOn(app)).toEqual(["Water the plants"]);
    });
  });
});
