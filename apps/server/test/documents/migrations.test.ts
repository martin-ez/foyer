import { evictDurableObject, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
      "Storage change 1 in apps/server/src/documents/migrations.ts failed: table household already exists",
    );
  });

  it("goes on as it is when newer code ran more storage changes before", async () => {
    await startAgainAfter("INSERT INTO migrations (number, ran_at) VALUES (1000, 0)");

    expect(await membersNow()).toEqual(["Alex"]);
  });
});
