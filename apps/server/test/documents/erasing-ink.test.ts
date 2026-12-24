import { reset, runInDurableObject } from "cloudflare:test";
import { create, toBinary } from "@bufbuild/protobuf";
import { newId } from "@foyer/shared/documents";
import { RowSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStorage } from "../../../client/src/documents/sync/storage";
import { tablesIn } from "../../src/backups";
import {
  change,
  checkDevices,
  type Device,
  itemCreate,
  join,
  lineCreate,
  makeSpace,
  theStore,
} from "./device";
import { closeApps, OpenApp, signIn } from "./open-app";
import { type DrawnOn, lastStorageChangeWithInk, startAgainFrom } from "./stored-ink";

let alex: Device;
let sam: Device;
let home: string;

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  alex = await join("Alex");
  sam = await join("Sam");
  home = await makeSpace(alex, "Home");
});

afterEach(async () => {
  await closeApps();
  await checkDevices();
  vi.restoreAllMocks();
  await reset();
});

const syncBoth = () => Promise.all([alex.sync(), sam.sync()]);

const eraseInkOf = (...places: DrawnOn[]) => startAgainFrom(lastStorageChangeWithInk, places);

async function untitledNote(spaceId = home): Promise<string> {
  const id = newId();
  expect(await alex.make(itemCreate(id, spaceId, { title: "" }))).toEqual([null]);
  return id;
}

describe("the paper app's ink", () => {
  it("is erased, wherever it was", async () => {
    const note = await untitledNote();

    await eraseInkOf({ spaceId: home, itemId: note }, { spaceId: home });

    const tables = await runInDurableObject(theStore(), (_, { storage: { sql } }) => tablesIn(sql));
    expect(tables).toContain("items");
    expect(tables).not.toContain("drawings");
    expect(tables).not.toContain("strokes");
  });

  it("takes a note that had nothing else from every device", async () => {
    const personal = await makeSpace(alex, "Personal", false);
    const archived = await makeSpace(alex, "Old plans");
    const spaces = [home, personal, archived];
    const notes: string[] = [];
    for (const spaceId of spaces) notes.push(await untitledNote(spaceId));
    await alex.make(change("spaceSetArchived", { spaceId: archived, archived: true }));
    await syncBoth();
    expect(notes.filter((id) => sam.has(id))).toHaveLength(2);

    await eraseInkOf(...notes.map((itemId, index) => ({ spaceId: spaces[index] ?? "", itemId })));

    await syncBoth();
    expect(notes.filter((id) => alex.has(id) || sam.has(id))).toEqual([]);
    expect([home, archived].every((id) => sam.has(id))).toBe(true);
  });

  it("leaves a note that has anything else, and one that never had ink", async () => {
    const ids = {
      titled: newId(),
      task: newId(),
      dated: newId(),
      withIcon: newId(),
      withWords: newId(),
      withNote: newId(),
      linked: newId(),
      linkedPrivately: newId(),
      ticked: newId(),
    };
    const drawn = Object.values(ids);
    const neverDrawn = await untitledNote();
    await alex.make(
      itemCreate(ids.titled, home, { title: "Garden" }),
      itemCreate(ids.task, home, { title: "", task: true }),
      itemCreate(ids.dated, home, { title: "", when: { starts: "2026-12-26" } }),
      itemCreate(ids.withIcon, home, { title: "", icon: "bin" }),
      itemCreate(ids.withWords, home, { title: "" }),
      lineCreate(newId(), ids.withWords, "Tomatoes by the wall"),
      itemCreate(ids.withNote, home, { title: "" }),
      itemCreate(newId(), ids.withNote, { title: "Shed" }),
      itemCreate(ids.linked, home, { title: "" }),
      lineCreate(newId(), home, `See [](item:${ids.linked})`),
      itemCreate(ids.linkedPrivately, home, { title: "" }),
      itemCreate(ids.ticked, home, { title: "", task: true }),
      change("itemTick", { tickId: newId(), itemId: ids.ticked }),
      change("itemSetTask", { itemId: ids.ticked, task: false }),
    );
    await sam.sync();
    const inSamsInbox = lineCreate(
      newId(),
      sam.space(SpaceKind.INBOX),
      `[](item:${ids.linkedPrivately})`,
    );
    expect(await sam.make(inSamsInbox)).toEqual([null]);

    await eraseInkOf(...drawn.map((itemId) => ({ spaceId: home, itemId })));

    await syncBoth();
    const left = Object.entries(ids).filter(([, id]) => alex.has(id) && sam.has(id));
    expect(left.map(([name]) => name)).toEqual(Object.keys(ids));
    expect(alex.has(neverDrawn)).toBe(true);
  });

  it("leaves a note deleted before to come back with the page it was deleted with", async () => {
    const page = newId();
    await alex.make(itemCreate(page, home, { title: "Garden" }));
    const note = await untitledNote(page);
    await alex.make(change("delete", { id: page }));

    await eraseInkOf({ spaceId: home, itemId: note });

    expect(await alex.make(change("restore", { id: page }))).toEqual([null]);
    await syncBoth();
    expect(sam.has(note)).toBe(true);
  });

  it("no longer keeps an item from turning into text, or its shared space from being private", async () => {
    const garden = newId();
    await alex.make(itemCreate(garden, home, { title: "Garden" }));
    const trips = await makeSpace(alex, "Trips");

    await eraseInkOf({ spaceId: home, itemId: garden }, { spaceId: trips });

    expect(
      await alex.make(
        change("itemTurnIntoText", { itemId: garden }),
        change("spaceSetShared", { spaceId: trips, shared: false }),
      ),
    ).toEqual([null, null]);
    await syncBoth();
    expect(sam.lines.get(garden)?.text).toBe("Garden");
    expect(sam.has(trips)).toBe(false);
  });

  it("goes from what a device keeps, which still sends what it hadn't", async () => {
    const person = await signIn("member@example.com");
    const disk = memoryStorage();
    const before = await OpenApp.open(person, { disk });
    const trips = before.makeSpace("Trips");
    await before.sent();
    await before.close();
    const { copy } = await disk.load();
    if (!copy) throw new Error("The device kept nothing.");
    const row = toBinary(RowSchema, create(RowSchema, { seq: 1n }));
    disk.keepCopy(copy, copy.cursor, [{ key: `drawing:${newId()}`, seq: 1, row }]);
    const offline = await OpenApp.open(person, { disk, connected: false });
    offline.make(itemCreate(newId(), trips, { title: "Boat" }));

    await eraseInkOf({ spaceId: trips });
    offline.goOnline();

    await offline.sent();
    await offline.shows(() => expect(offline.words(trips)).toEqual(["Boat"]));
    const { rows } = await disk.load();
    expect(rows.filter(({ key }) => key.startsWith("drawing:"))).toEqual([]);
    expect(rows.some(({ key }) => key === `item:${trips}`)).toBe(true);
  });
});
