import { evictDurableObject, reset, runInDurableObject } from "cloudflare:test";
import { env, withEnv } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyInterval } from "../src/backups";
import { householdMigrations, migrate, migrateHousehold } from "../src/migrations";
import { backups, emptyBucket, keys, manifestOf, rowsOf } from "./copies";
import { closeApps, OpenApp, signIn } from "./documents/open-app";

const papersStore = () => env.HOUSEHOLD.getByName("household");

type Member = {
  id: string;
  email: string;
  google_subject: string;
  name: string;
  joined_at: number;
};

const alex: Member = {
  id: "019a8f4e-5c00-7000-8000-000000000001",
  email: "alex@example.com",
  google_subject: "100000000000000000001",
  name: "Alex",
  joined_at: Date.UTC(2026, 10, 15),
};

function addMember(storage: DurableObjectStorage, member: Member) {
  storage.sql.exec(
    "INSERT INTO members (id, email, google_subject, name, joined_at) VALUES (?, ?, ?, ?, ?)",
    member.id,
    member.email,
    member.google_subject,
    member.name,
    member.joined_at,
  );
}

function members(storage: DurableObjectStorage): Member[] {
  return storage.sql
    .exec<Member>("SELECT id, email, google_subject, name, joined_at FROM members")
    .toArray();
}

function hasTable(storage: DurableObjectStorage, name: string): boolean {
  return (
    storage.sql
      .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", name)
      .toArray().length > 0
  );
}

function failedHouseholdMigration(settings: Env): Promise<string> {
  return runInDurableObject(papersStore(), (_, { storage }) => {
    storage.sql.exec("DELETE FROM migrations");
    try {
      withEnv(settings, () => migrateHousehold(storage));
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error("The household's migrations ran");
  });
}

afterEach(() => reset());

describe("the paper app's store", () => {
  it("holds one member for each Google account", async () => {
    const adding = runInDurableObject(papersStore(), (_, state) => {
      addMember(state.storage, alex);
      addMember(state.storage, { ...alex, id: "019a8f4e-5c00-7000-8000-000000000002" });
    });

    await expect(adding).rejects.toThrow();
  });

  it("keeps its members when it starts again", async () => {
    const household = papersStore();
    await runInDurableObject(household, (_, state) => addMember(state.storage, alex));

    await evictDurableObject(household);

    expect(await runInDurableObject(household, (_, state) => members(state.storage))).toEqual([
      alex,
    ]);
  });
});

describe("the paper app's weekly copies", () => {
  const aheadOfRealAlarms = Date.UTC(2054, 11, 20, 2);
  const firstCopyAt = Date.UTC(2054, 11, 20, 3);

  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: aheadOfRealAlarms }));

  afterEach(async () => {
    await closeApps();
    vi.useRealTimers();
    await emptyBucket();
  });

  const nextAlarm = () => runInDurableObject(papersStore(), (_, { storage }) => storage.getAlarm());

  async function runUntil(time: number): Promise<void> {
    vi.setSystemTime(time);
    for (;;) {
      await runInDurableObject(papersStore(), (household) => household.alarm());
      if (((await nextAlarm()) ?? 0) > time) return;
    }
  }

  it("go on, apart from the copies of the store in use", async () => {
    await runInDurableObject(papersStore(), (_, { storage }) => addMember(storage, alex));
    await backups.put("documents/2054-12-13/manifest.json", "{}");

    await runUntil(aheadOfRealAlarms);
    const beforeTheHour = await keys("2054");
    await runUntil(firstCopyAt);
    await runUntil(firstCopyAt + copyInterval);

    expect(beforeTheHour).toEqual([]);
    expect(await rowsOf("2054-12-20", "members")).toMatchObject([{ name: "Alex" }]);
    expect(await manifestOf("2054-12-27")).not.toBeNull();
    expect(await keys("documents/")).toEqual(["documents/2054-12-13/manifest.json"]);
  });

  it("aren't made for a household that never had the paper app", async () => {
    await OpenApp.open(await signIn("member@example.com"));

    expect(await nextAlarm()).toBeNull();
  });
});

describe("storage migrations", () => {
  it("run the ones added later, once each", async () => {
    const later = [...householdMigrations, "CREATE TABLE later (value TEXT)"];

    const result = await runInDurableObject(papersStore(), (_, state) => {
      migrate(state.storage, later);
      state.storage.sql.exec("INSERT INTO later (value) VALUES ('kept')");
      migrate(state.storage, later);
      return state.storage.sql.exec("SELECT value FROM later").toArray();
    });

    expect(result).toEqual([{ value: "kept" }]);
  });

  it("undo a migration that fails, and don't run the ones after it", async () => {
    const result = await runInDurableObject(papersStore(), (_, { storage }) => {
      let failed = false;
      try {
        migrate(storage, [
          ...householdMigrations,
          "CREATE TABLE half (value TEXT); INSERT INTO missing VALUES (1)",
          "CREATE TABLE after (value TEXT)",
        ]);
      } catch {
        failed = true;
      }
      const left = { half: hasTable(storage, "half"), after: hasTable(storage, "after") };

      migrate(storage, [...householdMigrations, "CREATE TABLE half (value TEXT)"]);
      return { failed, left, fixedOneRuns: hasTable(storage, "half") };
    });

    expect(result).toEqual({
      failed: true,
      left: { half: false, after: false },
      fixedOneRuns: true,
    });
  });

  it("run the ones written as functions, and undo one that fails", async () => {
    const result = await runInDurableObject(papersStore(), (_, { storage }) => {
      let failed = false;
      try {
        migrate(storage, [
          ...householdMigrations,
          (sql) => {
            sql.exec("CREATE TABLE half (value TEXT)");
            throw new Error("The migration failed");
          },
        ]);
      } catch {
        failed = true;
      }
      const left = hasTable(storage, "half");

      migrate(storage, [
        ...householdMigrations,
        (sql) => sql.exec("CREATE TABLE half (value TEXT)"),
      ]);
      return { failed, left, fixedOneRuns: hasTable(storage, "half") };
    });

    expect(result).toEqual({ failed: true, left: false, fixedOneRuns: true });
  });

  it("name a migration that fails by its number", async () => {
    const branchChange = "CREATE TABLE branch_change (value TEXT)";
    const mainChange = "CREATE TABLE main_change (value TEXT)";

    const migrating = runInDurableObject(papersStore(), (_, { storage }) => {
      migrate(storage, [...householdMigrations, branchChange]);
      migrate(storage, [...householdMigrations, mainChange, branchChange]);
    });

    await expect(migrating).rejects.toThrow(
      `Storage change ${householdMigrations.length + 2} in apps/server/src/migrations.ts failed: table branch_change already exists`,
    );
  });

  it("on a local backend, also say how to start the household afresh when one fails", async () => {
    const message = await failedHouseholdMigration({ ...env, DEV_SIGN_IN: "1" });

    expect(message).toContain(
      "Storage change 1 in apps/server/src/migrations.ts failed: table members already exists",
    );
    expect(message).toContain(
      "start the local household afresh: stop the local backend, delete apps/server/.wrangler/state",
    );
  });

  it("on a deployed backend, only name the one that fails", async () => {
    const message = await failedHouseholdMigration({ ...env, DEV_SIGN_IN: "0" });

    expect(message).toContain(
      "Storage change 1 in apps/server/src/migrations.ts failed: table members already exists",
    );
    expect(message).not.toContain(".wrangler/state");
  });

  it("leave storage that ran newer migrations as it is", async () => {
    const stillHasMembers = await runInDurableObject(papersStore(), (_, state) => {
      migrate(state.storage, []);
      return hasTable(state.storage, "members");
    });

    expect(stillHasMembers).toBe(true);
  });
});
