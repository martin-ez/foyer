import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type SqlFile, sqliteStorage } from "../../../src/documents/sync/sqlite-storage";
import type { KeptChange, KeptPicture, KeptRow } from "../../../src/documents/sync/storage";
import { sqliteFile } from "./sqlite-file";

let folder = "";
let file: SqlFile;

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "foyer-"));
  file = sqliteFile(path.join(folder, "member.db"));
});

afterEach(() => rmSync(folder, { recursive: true }));

const bytes = (...values: number[]) => new Uint8Array(values);

const row = (key: string, seq: number): KeptRow => ({ key, seq, row: bytes(seq) });

const copyAt = (cursor: number, generation = "one") => ({
  generation,
  cursor,
  complete: true,
  lacksRows: false,
  spacesToPull: ["home"],
});

const change = (changeId: string, order: number, says = order): KeptChange => ({
  changeId,
  order,
  change: bytes(says),
});

const picture = (pictureId: string, uploaded = false): KeptPicture => ({
  pictureId,
  uploaded,
  picture: bytes(1, 2, 3),
  thumbnail: bytes(4),
});

const nothing = { copy: null, rows: [], changes: [], pictures: [] };

async function afterRelaunch(close: () => Promise<void>) {
  await close();
  return sqliteStorage(file);
}

describe("the copy of the household on an iPad", () => {
  it("holds nothing the first time", async () => {
    expect(await sqliteStorage(file).load()).toEqual(nothing);
  });

  it("is still there the next time the app opens", async () => {
    const storage = sqliteStorage(file);
    storage.startCopy("one");
    storage.keepCopy(copyAt(9), 0, [row("line milk", 9), row("line eggs", 4)]);

    const next = await afterRelaunch(storage.close);

    const { copy, rows } = await next.load();
    expect(copy).toEqual(copyAt(9));
    expect(rows).toEqual([row("line eggs", 4), row("line milk", 9)]);
  });

  it("holds every row of a large household", async () => {
    const storage = sqliteStorage(file);
    const all = Array.from({ length: 950 }, (_, seq) => row(`line ${seq}`, seq));
    storage.startCopy("one");
    storage.keepCopy(copyAt(950), 0, all);

    expect((await storage.load()).rows).toHaveLength(950);
  });

  it("never replaces a row with an older one", async () => {
    const storage = sqliteStorage(file);
    storage.startCopy("one");

    storage.keepCopy(copyAt(9), 0, [row("line milk", 9)]);
    storage.keepCopy(copyAt(5), 0, [row("line milk", 5), row("line eggs", 4)]);

    const { copy, rows } = await storage.load();
    expect(rows).toEqual([row("line eggs", 4), row("line milk", 9)]);
    expect(copy?.cursor).toBe(9);
  });

  it("gets no further than the rows it has", async () => {
    const storage = sqliteStorage(file);
    storage.startCopy("one");
    storage.keepCopy(copyAt(12), 9, [row("line eggs", 12)]);

    expect((await storage.load()).copy?.cursor).toBe(0);
  });

  it("takes nothing of the store before once it starts over", async () => {
    const storage = sqliteStorage(file);
    storage.startCopy("one");
    storage.keepCopy(copyAt(9), 0, [row("line milk", 9)]);

    storage.startCopy("two");
    storage.keepCopy(copyAt(12, "one"), 0, [row("line eggs", 12)]);

    expect(await storage.load()).toMatchObject({
      copy: { generation: "two", cursor: 0 },
      rows: [],
    });
  });

  it("remembers that a row is gone until every change since could have come", async () => {
    const storage = sqliteStorage(file);
    storage.startCopy("one");
    storage.keepCopy(copyAt(9), 0, [{ key: "line milk", seq: 9, row: null }]);
    expect((await storage.load()).rows).toEqual([{ key: "line milk", seq: 9, row: null }]);

    storage.keepCopy(copyAt(20_000), 9, []);
    expect((await storage.load()).rows).toEqual([]);
  });
});

describe("what the household doesn't have yet", () => {
  it("comes back in the order it was made", async () => {
    const storage = sqliteStorage(file);
    storage.keepChanges([change("second", 2), change("first", 1)]);

    const next = await afterRelaunch(storage.close);

    expect((await next.load()).changes).toEqual([change("first", 1), change("second", 2)]);
  });

  it("keeps a change as it was last made, until it's answered", async () => {
    const storage = sqliteStorage(file);
    storage.keepChanges([change("typed", 1, 5), change("ticked", 2)]);
    storage.keepChanges([change("typed", 1, 6)]);
    storage.forgetChanges(["ticked"]);

    expect((await storage.load()).changes).toEqual([change("typed", 1, 6)]);
  });

  it("holds a picture until it's in the household", async () => {
    const storage = sqliteStorage(file);
    storage.keepPicture(picture("beach"));
    expect((await storage.load()).pictures).toEqual([{ pictureId: "beach", uploaded: false }]);
    expect(await storage.readPicture("beach")).toEqual(picture("beach"));

    storage.keepPicture(picture("beach", true));
    expect(await storage.readPicture("beach")).toEqual(picture("beach", true));

    storage.forgetPicture("beach");
    expect(await storage.readPicture("beach")).toBeNull();
  });

  it("stays when a session ends by itself, without the copy", async () => {
    const storage = sqliteStorage(file);
    storage.startCopy("one");
    storage.keepCopy(copyAt(9), 0, [row("line milk", 9)]);
    storage.keepChanges([change("typed", 1)]);

    await storage.forgetCopy();

    expect(await storage.load()).toEqual({ ...nothing, changes: [change("typed", 1)] });
  });

  it("stays when the session ends while the copy is still being written", async () => {
    const storage = sqliteStorage(file);
    storage.startCopy("one");
    storage.keepChanges([change("typed", 1)]);
    storage.keepCopy(copyAt(9), 0, [row("line milk", 9)]);

    await sqliteStorage(file).forgetCopy();

    expect(await storage.load()).toEqual({ ...nothing, changes: [change("typed", 1)] });
  });

  it("goes on signing out, though the household is still open", async () => {
    const storage = sqliteStorage(file);
    storage.startCopy("one");
    storage.keepCopy(copyAt(9), 0, [row("line milk", 9)]);
    storage.keepChanges([change("typed", 1)]);
    await storage.load();

    await sqliteStorage(file).forgetAll();
    await storage.close();

    expect(await sqliteStorage(file).load()).toEqual(nothing);
  });

  it("goes with everything else on signing out", async () => {
    const storage = sqliteStorage(file);
    storage.startCopy("one");
    storage.keepChanges([change("typed", 1)]);
    storage.keepPicture(picture("beach"));

    await storage.forgetAll();

    expect(await sqliteStorage(file).load()).toEqual(nothing);
  });
});

describe("an iPad that can't keep anything", () => {
  it("works on without", async () => {
    const storage = sqliteStorage({
      name: "full",
      open: () => Promise.reject(new Error("The disk is full.")),
      remove: async () => {},
    });
    storage.startCopy("one");
    storage.keepChanges([change("typed", 1)]);

    expect(await storage.load()).toEqual(nothing);
    expect(await storage.readPicture("beach")).toBeNull();
  });
});
