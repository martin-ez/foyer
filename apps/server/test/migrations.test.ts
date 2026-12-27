import { evictDurableObject, reset, runInDurableObject } from "cloudflare:test";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { insert } from "../src/act";
import { migrate } from "../src/migrations";
import { Device, join, theStore } from "./device";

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
