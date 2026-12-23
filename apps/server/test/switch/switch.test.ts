import { reset } from "cloudflare:test";
import { Code, ConnectError, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StatusService, UsualApp } from "@foyer/shared/gen/foyer/status/v1/status_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dailyCaptureLimit } from "../../src/capture-keys";
import { fakeGoogle } from "../../src/fake-google";
import { theHousehold } from "../../src/household";
import {
  backendUrl,
  captureClient,
  member,
  requestBackend,
  sessionCookieSetBy,
  signInWithGoogle,
} from "../backend";
import { connectGoogle, work } from "../calendar-helpers";
import {
  askToConvert,
  change,
  convert,
  makeNote,
  makeSpace,
  moveIn,
  moveOut,
  openNewApp,
  type Person,
  putPicture,
  spaceOfKind,
  tamper,
} from "../conversion/home";
import { type ChangeInit, Device, idOf, itemCreate } from "../sync-device";
import { askFor, moveToTheNewApp, refusalOf, take } from "./steps";

let alex: Person;
let sam: Person;
let home: string;

beforeEach(async () => {
  alex = await moveIn("member@example.com");
  sam = await moveIn("housemate@example.com");
  home = await makeSpace(alex, "Home");
});

afterEach(async () => {
  moveOut();
  vi.restoreAllMocks();
  await reset();
});

const task = (title: string) => itemCreate({ kind: ItemKind.TASK, spaceId: home, title });

const push = (device: Device, ...changes: ChangeInit[]) =>
  device.send({ case: "push", value: { pushId: "push", changes } });

const bearer = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

const keyOf = async ({ token }: Person) => (await captureClient().makeKey({}, bearer(token))).key;

const capture = (key: string, title: string) => captureClient().capture({ title }, bearer(key));

const usualApp = async () => {
  const transport = createConnectTransport({
    baseUrl: backendUrl,
    fetch: (input, init) => requestBackend(input.toString(), init),
  });
  return (await createClient(StatusService, transport).getStatus({})).usualApp;
};

async function reconnect({ token }: Person): Promise<Device> {
  const device = await Device.connect(token);
  await device.welcome();
  return device;
}

async function titlesIn(device: Device): Promise<string[]> {
  const rows = (await device.catchUp()).flatMap(({ rows }) => rows);
  return rows.flatMap(({ row }) => (row.case === "item" ? [row.value.title] : []));
}

const titlesInNewApp = async (person: Person) =>
  [...(await openNewApp(person)).items.values()].map(({ title }) => title);

const isSignedIn = async (token: string) => (await theHousehold().sessionFor(token)) !== null;

describe("asking for a step of the switch", () => {
  it("takes only a POST with the owner's secret, on a Worker that has one", async () => {
    const address = `${backendUrl}/switch`;

    expect((await requestBackend(address)).status).toBe(405);
    expect((await requestBackend(address, { method: "POST", body: "{}" })).status).toBe(403);
    expect((await askFor({ step: "freeze" }, "another-secret")).status).toBe(401);
    expect((await take("status")).frozenAt).toBe(null);
  });

  it("refuses anything but a step it knows", async () => {
    expect((await askFor("not JSON")).status).toBe(400);
    expect(await refusalOf("jump")).toContain("Say which step");
  });

  it("says how the household stands", async () => {
    const before = await take("status");
    await take("freeze");
    await convert();

    expect(before).toEqual({
      frozenAt: null,
      switchedAt: null,
      wentBackAt: null,
      devices: 2,
      owesGoogle: false,
      google: {
        ...{ on: false, people: 0, toConnectAgain: 0 },
        ...{ calendarsToMake: 0, toWrite: 0, calendarsToDelete: 0 },
      },
      notReady: "Nothing has been converted yet.",
    });
    expect(await take("status")).toMatchObject({
      frozenAt: expect.any(Number),
      switchedAt: null,
      notReady: null,
    });
  });
});

describe("freezing today's store", () => {
  it("says why to every device, and keeps answering what they read", async () => {
    await change(alex, task("Water the plants"));

    await take("freeze");

    const { why } = await sam.device.next("frozen");
    expect(why).toContain("Foyer is moving to its new app.");
    expect(await titlesIn(sam.device)).toEqual(["Water the plants"]);
  });

  it("leaves what a device sends unanswered, so the device keeps it", async () => {
    await take("freeze");
    await alex.device.next("frozen");

    push(alex.device, task("Buy milk"));
    await alex.device.next("frozen");

    expect(await alex.device.all("committed")).toEqual([]);
    expect(await titlesIn(sam.device)).toEqual([]);
  });

  it("says why to a device that opens later", async () => {
    await take("freeze");

    const late = await reconnect(sam);

    expect((await late.next("frozen")).why).toContain("moving to its new app");
    late.close();
  });

  it("takes no picture, capture, Google calendar or new member", async () => {
    const { pageId } = await makeNote(alex, home, "Planting");
    const key = await keyOf(alex);
    await take("freeze");

    await expect(putPicture(alex, pageId)).rejects.toThrow();
    await expect(connectGoogle(alex.token)).rejects.toThrow();
    await expect(moveIn("flatmate@example.com")).rejects.toThrow("moving to its new app");
    const refused = await capture(key, "Buy milk").catch(ConnectError.from);
    expect(refused).toMatchObject({
      code: Code.Unavailable,
      rawMessage: "Foyer is moving to its new app. Try again in a few minutes.",
    });
  });

  it("still lets members sign in", async () => {
    await take("freeze");

    const { token } = await moveIn("member@example.com");

    expect(await isSignedIn(token)).toBe(true);
  });

  it("waits for what Google is still owed, unless the owner goes on anyway", async () => {
    await connectGoogle(alex.token);
    await work();
    fakeGoogle.down = true;
    const days = { startsOn: "2036-12-20", endsOn: "2036-12-21" };
    await change(alex, itemCreate({ kind: ItemKind.EVENT, spaceId: home, title: "Trip", ...days }));

    const refused = await refusalOf("freeze");
    const anyway = await askFor({ step: "freeze", anyway: true });
    fakeGoogle.down = false;

    expect(refused).toContain("still has changes to write to Google");
    expect(anyway.status).toBe(200);
    expect((await take("status")).frozenAt).not.toBe(null);
  });

  it("has devices connect again once it's unfrozen, and takes what they kept", async () => {
    await take("freeze");
    push(alex.device, task("Buy milk"));

    expect((await take("unfreeze")).frozenAt).toBe(null);
    await alex.device.closed;
    const again = await reconnect(alex);
    await again.push(task("Buy milk"));

    expect(await titlesIn(again)).toEqual(["Buy milk"]);
    again.close();
  });
});

describe("switching", () => {
  it("waits until today's store is frozen", async () => {
    await convert();

    expect(await refusalOf("switch")).toBe("Freeze today's store first.");
    expect(await usualApp()).toBe(UsualApp.TODAYS);
  });

  it("waits for a conversion that passed every check", async () => {
    await change(alex, task("Water the plants"));
    await take("freeze");
    expect(await refusalOf("switch")).toBe("Nothing has been converted yet.");

    await askToConvert({ start: "" });
    expect(await refusalOf("switch")).toContain("didn't finish");

    await convert({
      before: {
        checks: () => tamper("UPDATE items SET title = 'Drown them' WHERE title LIKE 'Water%'"),
      },
    });
    expect(await refusalOf("switch")).toMatch(/of the conversion's \d+ checks failed\./);
    expect((await take("status")).switchedAt).toBe(null);
  });

  it("waits for a conversion of today's store as it is now", async () => {
    await convert();
    await change(alex, task("Water the plants"));
    await take("freeze");

    expect(await refusalOf("switch")).toContain("changed since it was converted");
  });

  it("opens the new app at the usual address, with everything in it", async () => {
    await change(alex, task("Water the plants"));
    expect(await usualApp()).toBe(UsualApp.TODAYS);

    await moveToTheNewApp();

    expect(await usualApp()).toBe(UsualApp.NEW);
    expect(await titlesInNewApp(sam)).toContain("Water the plants");
  });

  it("keeps everyone signed in, and today's app readable", async () => {
    await change(alex, task("Water the plants"));
    await moveToTheNewApp();

    const device = await reconnect(alex);

    expect((await device.next("frozen")).why).toContain("has moved to its new app");
    expect(await titlesIn(device)).toEqual(["Water the plants"]);
    push(device, task("Buy milk"));
    await device.next("frozen");
    expect(await titlesInNewApp(alex)).not.toContain("Buy milk");
    device.close();
  });

  it("still opens today's app to read for someone who signs in to it since", async () => {
    await change(alex, task("Water the plants"));
    await moveToTheNewApp();

    const since = await moveIn("member@example.com");

    expect(await titlesIn(since.device)).toEqual(["Water the plants"]);
  });

  it("lets a member back in with Google as who they were", async () => {
    const signedIn = async () => {
      const { returned } = await signInWithGoogle({ ...member, sub: "1" });
      const cookie = sessionCookieSetBy(returned)?.split("=")[1] ?? "";
      return (await theHousehold().sessionFor(cookie))?.member.id;
    };
    const before = await signedIn();
    await moveToTheNewApp();

    expect(await signedIn()).toBe(before);
  });

  it("gives someone new their own Inbox in the new app", async () => {
    await moveToTheNewApp();

    const flatmate = await moveIn("flatmate@example.com");

    const spaces = [...(await openNewApp(flatmate)).items.values()].filter(({ space }) => space);
    expect(spaces.map(({ space }) => space?.ownerId)).toContain(flatmate.memberId);
  });

  it("keeps the household's currency, whoever signs in since", async () => {
    await theHousehold().joinWithoutGoogle("member@example.com", "en-CA");
    await moveToTheNewApp();

    await signInWithGoogle(member, { acceptLanguage: "es-MX" });

    expect((await openNewApp(alex)).household?.currency).toBe("CAD");
  });

  it.each([
    ["with Google", () => signInWithGoogle(member, { acceptLanguage: "es-MX" })],
    ["without it", () => theHousehold().joinWithoutGoogle("member@example.com", "es-MX")],
  ])(
    "takes a currency from someone signing in %s, for a household without one",
    async (_, signIn) => {
      await moveToTheNewApp();
      expect((await openNewApp(alex)).household?.currency).toBe("");

      await signIn();

      expect((await openNewApp(alex)).household?.currency).toBe("MXN");
    },
  );

  it("adds what a Shortcut captures to the new app's Inbox", async () => {
    const key = await keyOf(alex);
    await moveToTheNewApp();
    const device = await openNewApp(alex);

    await capture(key, "  Buy milk ");
    await capture(key, "Buy bread");
    await device.sync();

    const inbox = await spaceOfKind(alex, SpaceKind.INBOX);
    const titles = device.rowsOf(inbox).map((id) => device.items.get(id)?.title);
    expect(titles).toEqual(["Buy milk", "Buy bread"]);
    expect(await titlesInNewApp(sam)).not.toContain("Buy milk");
  });

  it("goes on counting what a key captures in a day", async () => {
    const key = await keyOf(alex);
    for (let count = 1; count < dailyCaptureLimit; count++) await capture(key, "Buy milk");
    await moveToTheNewApp();

    await capture(key, "Buy milk");
    const refused = await capture(key, "Buy milk").catch(ConnectError.from);

    expect(refused).toMatchObject({ code: Code.ResourceExhausted });
  });

  it("replaces and removes a Shortcut's key in the new store", async () => {
    const old = await keyOf(alex);
    await moveToTheNewApp();

    const key = await keyOf(alex);
    await expect(capture(old, "Buy milk")).rejects.toThrow();
    await capture(key, "Buy milk");
    await captureClient().removeKey({}, bearer(alex.token));

    await expect(capture(key, "Buy bread")).rejects.toThrow();
    expect(await titlesInNewApp(alex)).toContain("Buy milk");
  });

  it("refuses to convert again, which would replace what's written since", async () => {
    await moveToTheNewApp();

    const response = await askToConvert({ start: "" });

    expect(response.status).toBe(409);
    expect(await response.text()).toContain("has switched to the new app");
  });

  it("can be asked for again, and can't be undone by unfreezing", async () => {
    await moveToTheNewApp();
    const { switchedAt } = await take("status");

    expect((await take("switch")).switchedAt).toBe(switchedAt);
    expect(await refusalOf("unfreeze")).toContain("Go back instead");
  });
});

describe("going back", () => {
  it("opens today's app again, which can be changed", async () => {
    await change(alex, task("Water the plants"));
    await moveToTheNewApp();

    expect(await take("go-back")).toMatchObject({
      frozenAt: null,
      switchedAt: null,
      wentBackAt: expect.any(Number),
    });

    expect(await usualApp()).toBe(UsualApp.TODAYS);
    const device = await reconnect(alex);
    await device.push(task("Buy milk"));
    expect(await titlesIn(device)).toEqual(["Water the plants", "Buy milk"]);
    device.close();
  });

  it("keeps the sessions from before the switch, and ends those started since", async () => {
    await moveToTheNewApp();
    const since = await moveIn("member@example.com");

    await take("go-back");

    expect(await isSignedIn(alex.token)).toBe(true);
    expect(await isSignedIn(since.token)).toBe(false);
  });

  it("keeps someone signed out who signed out since the switch", async () => {
    await moveToTheNewApp();
    await theHousehold().endSession(alex.token);
    expect(await isSignedIn(alex.token)).toBe(false);

    await take("go-back");

    expect(await isSignedIn(alex.token)).toBe(false);
  });

  it("captures into today's Inbox again", async () => {
    const key = await keyOf(alex);
    await moveToTheNewApp();
    await take("go-back");

    await capture(key, "Buy milk");

    const device = await reconnect(alex);
    expect(await titlesIn(device)).toEqual(["Buy milk"]);
    device.close();
  });

  it("takes a switch to go back from, once", async () => {
    expect(await refusalOf("go-back")).toBe("The household hasn't switched.");
    await moveToTheNewApp();

    const { wentBackAt } = await take("go-back");

    expect((await take("go-back")).wentBackAt).toBe(wentBackAt);
  });

  it("leaves today's store frozen for another switch when it's asked for again", async () => {
    await moveToTheNewApp();
    await take("go-back");
    await take("freeze");

    expect((await take("go-back")).frozenAt).toEqual(expect.any(Number));
  });

  it("can switch again, after another conversion", async () => {
    await moveToTheNewApp();
    await take("go-back");
    const device = await reconnect(alex);
    const added = task("Buy milk");
    await device.push(added);
    device.close();

    await moveToTheNewApp();

    expect(await usualApp()).toBe(UsualApp.NEW);
    expect((await openNewApp(alex)).items.has(idOf(added))).toBe(true);
    expect((await take("status")).wentBackAt).toBe(null);
  });
});
