import { reset, runInDurableObject } from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import { migrate, migrations } from "../../src/documents/migrations";
import { theStore } from "./device";

afterEach(() => reset());

const inStore = <Answer>(ask: (storage: DurableObjectStorage) => Answer): Promise<Answer> =>
  runInDurableObject(theStore(), (_, { storage }) => ask(storage));

const tablesOf = ({ sql }: DurableObjectStorage): string[] =>
  sql
    .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .toArray()
    .map(({ name }) => name);

const lastRun = ({ sql }: DurableObjectStorage): number | null =>
  sql.exec<{ last: number | null }>("SELECT max(number) AS last FROM migrations").one().last;

function startWithTheFirstOnly(storage: DurableObjectStorage): void {
  storage.transactionSync(() => {
    storage.sql.exec("PRAGMA defer_foreign_keys = on");
    for (const table of tablesOf(storage)) {
      if (!/^(sqlite|_cf)_/.test(table)) storage.sql.exec(`DROP TABLE "${table}"`);
    }
  });
  migrate(storage, 1);
}

function failureOf(migrating: () => void): string {
  try {
    migrating();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Every storage change ran");
}

describe("storage changes", () => {
  it("run once each, those added later too", async () => {
    const numbers = await inStore((storage) => {
      startWithTheFirstOnly(storage);
      const first = lastRun(storage);
      migrate(storage);
      migrate(storage);
      return { first, last: lastRun(storage) };
    });

    expect(numbers).toEqual({ first: 1, last: migrations.length });
  });

  it("name one that fails by its number, undo it and don't run the rest", async () => {
    const { failure, before, after } = await inStore((storage) => {
      startWithTheFirstOnly(storage);
      storage.sql.exec("DELETE FROM migrations");
      const before = { tables: tablesOf(storage), last: lastRun(storage) };
      const failure = failureOf(() => migrate(storage));
      return { failure, before, after: { tables: tablesOf(storage), last: lastRun(storage) } };
    });

    expect(failure).toContain(
      "Storage change 1 in apps/server/src/documents/migrations.ts failed: table household already exists",
    );
    expect(after).toEqual(before);
  });

  it("leave storage that ran newer ones as it is", async () => {
    const newer = migrations.length + 1;
    const { before, after, last } = await inStore((storage) => {
      storage.sql.exec("INSERT INTO migrations (number, ran_at) VALUES (?, 0)", newer);
      const before = tablesOf(storage);
      migrate(storage);
      return { before, after: tablesOf(storage), last: lastRun(storage) };
    });

    expect(after).toEqual(before);
    expect(last).toBe(newer);
  });
});
