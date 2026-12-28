import { evictDurableObject, reset, runInDurableObject } from "cloudflare:test";
import { newId } from "@foyer/shared";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { insert } from "../src/act";
import { migrate } from "../src/migrations";
import { Device, itemCreate, join, theStore } from "./device";

afterEach(() => reset());

let alexId: string;

beforeEach(async () => {
  alexId = (await join("Alex")).memberId;
});

async function startAgainAfter(statement: string): Promise<void> {
  await runInDurableObject(theStore(), (_, { storage }) => {
    storage.sql.exec(statement);
  });
  await evictDurableObject(theStore());
}

async function membersNow(): Promise<string[]> {
  const newDevice = new Device(alexId);
  await newDevice.sync();
  return [...newDevice.members.values()].map(({ name }) => name);
}

describe("a household whose code changes how it's stored", () => {
  it("keeps what it holds when it starts again", async () => {
    await evictDurableObject(theStore());

    expect(await membersNow()).toEqual(["Alex"]);
  });

  it("says which storage change failed", async () => {
    await startAgainAfter("DELETE FROM migrations");

    await expect(theStore().fetch("https://foyer.test/")).rejects.toThrow(
      "Storage change 1 in apps/server/src/migrations.ts failed: table household already exists",
    );
  });

  it("goes on as it is when newer code ran more storage changes before", async () => {
    await startAgainAfter("INSERT INTO migrations (number, ran_at) VALUES (1000, 0)");

    expect(await membersNow()).toEqual(["Alex"]);
  });
});

describe("a household from before there were habits", () => {
  const lastStorageChangeBeforeHabits = 16;

  it("gets a Habits with a daily puzzle for each member, which only they see", async () => {
    const samId = (await join("Sam")).memberId;
    await runInDurableObject(theStore(), async (_, { storage }) => {
      const { sql } = storage;
      const rows = (query: string) => sql.exec(query).toArray();
      const inboxes = `(SELECT item_id FROM spaces WHERE kind = ${SpaceKind.INBOX})`;
      const before = {
        members: rows("SELECT * FROM members"),
        items: rows(`SELECT * FROM items WHERE id IN ${inboxes}`),
        spaces: rows(`SELECT * FROM spaces WHERE item_id IN ${inboxes}`),
      };
      await storage.deleteAll();
      migrate(storage, lastStorageChangeBeforeHabits);
      for (const [table, each] of Object.entries(before)) {
        for (const row of each) insert(sql, table, row);
      }
    });
    await evictDurableObject(theStore());

    for (const memberId of [alexId, samId]) {
      const device = new Device(memberId);
      await device.sync();
      const habits = [...device.items.values()].filter(
        ({ space }) => space?.kind === SpaceKind.HABITS,
      );
      expect(habits.map(({ space }) => [space?.ownerId, space?.shared])).toEqual([
        [memberId, false],
      ]);
      const puzzles = [...device.items.values()].filter(({ habit }) => habit?.puzzle);
      expect(puzzles.map(({ parentId, createdBy }) => [parentId, createdBy])).toEqual([
        [habits[0]?.id, memberId],
      ]);
    }
  });
});

describe("a household from before the daily puzzle had several games", () => {
  const lastStorageChangeWithYarnAlone = 19;

  it("keeps the days that Yarn was solved, with its boards", async () => {
    const solved = new Map([
      ["2026-12-20", { squares: "012120201", slides: 3 }],
      ["2026-12-21", { squares: "0120120120120120", slides: 41 }],
    ]);
    const read = newId();
    const first = new Device(alexId);
    await first.sync();
    const habits = first.space(SpaceKind.HABITS);
    const puzzle = [...first.items.values()].find(({ habit }) => habit?.puzzle)?.id ?? "";
    await first.make(itemCreate(read, habits, { habit: { colour: "moss" } }));
    const tick = (item_id: string, occurrence: string, board: object) => ({
      id: newId(),
      item_id,
      occurrence,
      done_by: alexId,
      done_at: Date.UTC(2026, 11, 21),
      change_id: newId(),
      seq: 1,
      ...board,
    });

    await runInDurableObject(theStore(), (_, { storage: { sql } }) => {
      sql.exec("DELETE FROM migrations WHERE number > ?", lastStorageChangeWithYarnAlone);
      sql.exec(`
        ALTER TABLE ticks DROP COLUMN solved;
        ALTER TABLE ticks ADD COLUMN squares TEXT;
        ALTER TABLE ticks ADD COLUMN slides INTEGER`);
      for (const [day, board] of solved) insert(sql, "ticks", tick(puzzle, day, board));
      insert(sql, "ticks", tick(read, "2026-12-21", {}));
    });
    await evictDurableObject(theStore());

    const device = new Device(alexId);
    await device.sync();
    const ticks = [...device.ticks.values()];
    expect(ticks).toHaveLength(3);
    for (const [occurrence, board] of solved) {
      const ticked = ticks.find((each) => each.itemId === puzzle && each.occurrence === occurrence);
      expect(ticked?.solved).toMatchObject(board);
    }
    expect(ticks.find(({ itemId }) => itemId === read)?.solved).toBeUndefined();
  });
});
