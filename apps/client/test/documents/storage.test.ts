import { describe, expect, it } from "vitest";
import { type KeptRow, memoryStorage } from "../../src/documents/sync/storage";

const row = (key: string, seq: number): KeptRow => ({ key, seq, row: new Uint8Array([seq]) });

const copyAt = (cursor: number, generation = "one") => ({
  generation,
  cursor,
  complete: true,
  lacksRows: false,
  spacesToPull: [],
});

describe("a copy that two tabs keep", () => {
  it("never replaces a row with an older one", async () => {
    const storage = memoryStorage();
    storage.startCopy("one");

    storage.keepCopy(copyAt(9), 0, [row("line milk", 9)]);
    storage.keepCopy(copyAt(5), 0, [row("line milk", 5), row("line eggs", 4)]);

    const { copy, rows } = await storage.load();
    expect(rows).toEqual([row("line milk", 9), row("line eggs", 4)]);
    expect(copy?.cursor).toBe(9);
  });

  it("gets no further than the rows it has when another tab starts it over", async () => {
    const storage = memoryStorage();
    storage.startCopy("one");
    storage.keepCopy(copyAt(9), 0, [row("line milk", 9)]);

    storage.startCopy("one");
    storage.keepCopy(copyAt(12), 9, [row("line eggs", 12)]);
    expect((await storage.load()).copy?.cursor).toBe(0);

    storage.keepCopy(copyAt(12), 0, [row("line milk", 9), row("line eggs", 12)]);
    expect((await storage.load()).copy?.cursor).toBe(12);
  });

  it("takes nothing from a tab still on the store before", async () => {
    const storage = memoryStorage();
    storage.startCopy("two");

    storage.keepCopy(copyAt(9, "one"), 0, [row("line milk", 9)]);

    expect(await storage.load()).toMatchObject({ copy: { cursor: 0 }, rows: [] });
  });
});
