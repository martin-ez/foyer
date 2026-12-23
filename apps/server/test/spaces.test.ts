import { reset, runInDurableObject } from "cloudflare:test";
import { env, withEnv } from "cloudflare:workers";
import { newId } from "@foyer/shared";
import { afterEach, describe, expect, it } from "vitest";
import { type GoogleAccount, theHousehold } from "../src/household";
import { householdMigrations, migrate } from "../src/migrations";
import { localBackendUrl, member, requestBackend, signInWithGoogle } from "./backend";

type Space = {
  id: string;
  kind: "inbox" | "personal" | "shared" | "budget";
  owner_id: string | null;
  name: string | null;
  created_by: string | null;
  created_at: number;
};

const alex: GoogleAccount = { subject: "1", email: "alex@example.com", name: "Alex" };
const sam: GoogleAccount = { subject: "2", email: "sam@example.com", name: "Sam" };

function join(account: GoogleAccount): Promise<string> {
  const allowlist = JSON.stringify([alex.email, sam.email]);
  return runInDurableObject(theHousehold(), async (household) => {
    const joined = await (withEnv({ ...env, HOUSEHOLD_MEMBERS: allowlist }, () =>
      household.join(account),
    ) as ReturnType<typeof household.join>);
    if (!joined) throw new Error(`${account.email} wasn't let in`);
    return joined.id;
  });
}

function spaces(): Promise<Space[]> {
  return runInDurableObject(theHousehold(), (_, { storage }) =>
    storage.sql.exec<Space>("SELECT * FROM spaces ORDER BY kind, id").toArray(),
  );
}

function membersSpaces(): Promise<Space[]> {
  return spaces().then((all) => all.filter((space) => space.kind !== "budget"));
}

function spacesOf(memberId: string): Promise<Space[]> {
  return spaces().then((all) => all.filter((space) => space.owner_id === memberId));
}

function addSharedSpace(createdBy: string, name = "Home"): Promise<string> {
  const id = newId();
  return runInDurableObject(theHousehold(), (_, { storage }) => {
    storage.sql.exec(
      "INSERT INTO spaces (id, kind, owner_id, name, created_by, created_at) VALUES (?, 'shared', NULL, ?, ?, ?)",
      id,
      name,
      createdBy,
      Date.now(),
    );
    return id;
  });
}

function spaceOf(memberId: string, kind: Space["kind"]): Promise<string> {
  return spacesOf(memberId).then((own) => own.find((space) => space.kind === kind)?.id ?? "");
}

afterEach(() => reset());

describe("joining the household", () => {
  it("gives a new member their Inbox and a personal space named Personal", async () => {
    const before = Date.now();
    const alexId = await join(alex);

    const own = await spacesOf(alexId);

    expect(own).toEqual([
      expect.objectContaining({ kind: "inbox", owner_id: alexId, name: null, created_by: alexId }),
      expect.objectContaining({
        kind: "personal",
        owner_id: alexId,
        name: "Personal",
        created_by: alexId,
      }),
    ]);
    for (const space of own) {
      expect(space.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(space.created_at).toBeGreaterThanOrEqual(before);
    }
  });

  it("numbers a new member's personal space when a shared space is named Personal", async () => {
    await addSharedSpace(await join(alex), "personal");

    const own = await spacesOf(await join(sam));

    expect(own.map(({ name }) => name)).toEqual([null, "Personal 2"]);
  });

  it("names a new member's personal space Personal when other members have one", async () => {
    await join(alex);

    const own = await spacesOf(await join(sam));

    expect(own.map(({ name }) => name)).toEqual([null, "Personal"]);
  });

  it("gives a member no more spaces when they sign in again", async () => {
    const alexId = await join(alex);
    await join(alex);

    expect(await spacesOf(alexId)).toHaveLength(2);
  });

  it("gives someone who signs in with Google their first spaces", async () => {
    await signInWithGoogle(member);

    expect((await membersSpaces()).map((space) => [space.kind, space.name])).toEqual([
      ["inbox", null],
      ["personal", "Personal"],
    ]);
  });

  it("gives someone who signs in without Google their first spaces", async () => {
    await requestBackend(`${localBackendUrl}/auth/dev?email=${member.email}`);

    expect((await membersSpaces()).map((space) => [space.kind, space.name])).toEqual([
      ["inbox", null],
      ["personal", "Personal"],
    ]);
  });

  it("gives each member one Inbox only", async () => {
    const alexId = await join(alex);

    const addingAnother = runInDurableObject(theHousehold(), (_, { storage }) => {
      storage.sql.exec(
        "INSERT INTO spaces (id, kind, owner_id, name, created_by, created_at) VALUES (?, 'inbox', ?, NULL, ?, ?)",
        newId(),
        alexId,
        alexId,
        Date.now(),
      );
    });

    await expect(addingAnother).rejects.toThrow();
  });
});

describe("who can see a space", () => {
  it("lets only its owner see an Inbox", async () => {
    const alexId = await join(alex);
    const samId = await join(sam);
    const inbox = await spaceOf(alexId, "inbox");

    expect(await theHousehold().canSee(alexId, inbox)).toBe(true);
    expect(await theHousehold().canSee(samId, inbox)).toBe(false);
  });

  it("lets only its owner see a personal space", async () => {
    const alexId = await join(alex);
    const samId = await join(sam);
    const personal = await spaceOf(alexId, "personal");

    expect(await theHousehold().canSee(alexId, personal)).toBe(true);
    expect(await theHousehold().canSee(samId, personal)).toBe(false);
  });

  it("lets every member see a shared space, including members who join after it was made", async () => {
    const alexId = await join(alex);
    const shared = await addSharedSpace(alexId);
    const samId = await join(sam);

    expect(await theHousehold().canSee(alexId, shared)).toBe(true);
    expect(await theHousehold().canSee(samId, shared)).toBe(true);
  });

  it("lets nobody see a space that doesn't exist", async () => {
    const alexId = await join(alex);

    expect(await theHousehold().canSee(alexId, newId())).toBe(false);
  });

  it("lets someone who isn't a member see no space, not even a shared one", async () => {
    const shared = await addSharedSpace(await join(alex));

    expect(await theHousehold().canSee(newId(), shared)).toBe(false);
  });
});

describe("storage from before spaces", () => {
  it("gives the members who had already joined their Inbox and a personal space named Personal", async () => {
    const alexId = newId();

    const given = await runInDurableObject(theHousehold(), async (_, { storage }) => {
      await storage.deleteAll();
      migrate(storage, householdMigrations.slice(0, 2));
      storage.sql.exec(
        "INSERT INTO members (id, email, google_subject, name, joined_at) VALUES (?, ?, ?, ?, ?)",
        alexId,
        alex.email,
        alex.subject,
        alex.name,
        Date.now(),
      );

      migrate(storage, householdMigrations);
      return storage.sql.exec<Space>("SELECT * FROM spaces ORDER BY kind, id").toArray();
    });

    expect(given.map(({ kind, owner_id, name }) => ({ kind, owner_id, name }))).toEqual([
      { kind: "budget", owner_id: null, name: "Budget" },
      { kind: "inbox", owner_id: alexId, name: null },
      { kind: "personal", owner_id: alexId, name: "Personal" },
    ]);
  });
});
