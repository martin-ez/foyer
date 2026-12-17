import { reset, runInDurableObject } from "cloudflare:test";
import { newId } from "@foyer/shared";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { ChangeResult, Row } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it } from "vitest";
import { theHousehold } from "../src/household";
import { householdMigrations, migrate } from "../src/migrations";
import {
  Device,
  idOf,
  madeAt,
  signIn,
  spaceCreate,
  spaceSetArchived,
  spaceSetShowDone,
} from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";

const devices: Device[] = [];

async function connect(email: string): Promise<Device> {
  const device = await Device.connect((await signIn(email)).token);
  devices.push(device);
  await device.welcome();
  return device;
}

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  await reset();
});

function spacesIn(rows: Row[]): Space[] {
  return rows.flatMap(({ row }) => (row.case === "space" ? [row.value] : []));
}

async function spacesSeenBy(device: Device): Promise<Space[]> {
  return spacesIn((await device.catchUp()).flatMap(({ rows }) => rows));
}

async function showsDone(device: Device, spaceId: string): Promise<boolean | undefined> {
  return (await spacesSeenBy(device)).find(({ id }) => id === spaceId)?.showDone;
}

async function spaceOf(device: Device, kind: SpaceKind): Promise<string> {
  return (await spacesSeenBy(device)).find((space) => space.kind === kind)?.id ?? "";
}

function resultsOf({ results }: { results: ChangeResult[] }) {
  return results.map((result) =>
    result.result.case === "refused"
      ? { refused: result.result.value.reason }
      : { committed: result.result.case === "seq" },
  );
}

async function newSharedSpace(device: Device): Promise<string> {
  const create = spaceCreate({ name: "Garden" });
  await device.push(create);
  return idOf(create);
}

describe("a space's done tasks", () => {
  it("show in every space a member sees until someone hides them", async () => {
    const device = await connect(alex);
    await newSharedSpace(device);

    const spaces = await spacesSeenBy(device);

    expect(spaces.map(({ kind }) => kind).sort()).toEqual([
      SpaceKind.INBOX,
      SpaceKind.PERSONAL,
      SpaceKind.SHARED,
      SpaceKind.BUDGET,
    ]);
    expect(spaces.every(({ showDone }) => showDone)).toBe(true);
  });

  it("are hidden and shown again by any member, for everyone who sees a shared space", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    await alexDevice.updates();
    await samDevice.updates();

    expect(resultsOf(await samDevice.push(spaceSetShowDone(spaceId, false)))).toEqual([
      { committed: true },
    ]);

    const [hidden] = spacesIn(await alexDevice.updates());
    expect([hidden?.id, hidden?.showDone]).toEqual([spaceId, false]);
    expect(await showsDone(alexDevice, spaceId)).toBe(false);

    await alexDevice.push(spaceSetShowDone(spaceId, true));

    expect(await showsDone(samDevice, spaceId)).toBe(true);
  });

  it("are hidden in a personal space only by its owner, and never in the Inbox", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const personal = await spaceOf(alexDevice, SpaceKind.PERSONAL);
    const inbox = await spaceOf(alexDevice, SpaceKind.INBOX);

    const results = [
      ...resultsOf(await alexDevice.push(spaceSetShowDone(personal, false))),
      ...resultsOf(await samDevice.push(spaceSetShowDone(personal, true))),
      ...resultsOf(await alexDevice.push(spaceSetShowDone(inbox, false))),
      ...resultsOf(await alexDevice.push(spaceSetShowDone(newId(), false))),
    ];

    expect(results).toEqual([
      { committed: true },
      { refused: "There's no such space." },
      { refused: "The Inbox always shows its done tasks." },
      { refused: "There's no such space." },
    ]);
    expect(await showsDone(alexDevice, personal)).toBe(false);
    expect(await showsDone(alexDevice, inbox)).toBe(true);
  });

  it("keep the change made last, even when an older one made offline arrives after it", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const at = (hour: number) => ({ at: madeAt(Date.UTC(2026, 11, 16, hour)) });

    await samDevice.push(spaceSetShowDone(spaceId, false, at(11)));
    const late = await alexDevice.push(spaceSetShowDone(spaceId, true, at(10)));

    expect(resultsOf(late)).toEqual([{ committed: true }]);
    expect(await showsDone(alexDevice, spaceId)).toBe(false);
  });

  it("can't be hidden or shown in an archived space, and stay as they were when it's restored", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    await device.push(spaceSetShowDone(spaceId, false));
    await device.push(spaceSetArchived(spaceId, true));

    const refused = await device.push(spaceSetShowDone(spaceId, true));
    await device.push(spaceSetArchived(spaceId, false));

    expect(resultsOf(refused)).toEqual([
      { refused: "This space is archived. Restore it to change it." },
    ]);
    expect(await showsDone(device, spaceId)).toBe(false);
  });
});

describe("storage from before done tasks could be hidden", () => {
  it("shows every space's done tasks, and sends the spaces again", async () => {
    const [alexId, samId] = [newId(), newId()];
    const before = await runInDurableObject(theHousehold(), async (_, { storage }) => {
      await storage.deleteAll();
      const showDone = householdMigrations.findIndex((migration) =>
        String(migration).includes("ADD COLUMN show_done"),
      );
      migrate(storage, householdMigrations.slice(0, showDone));
      const { sql } = storage;
      let seq = 0;
      for (const [id, email, joinedAt] of [
        [alexId, alex, 1],
        [samId, sam, 2],
      ] as const) {
        sql.exec(
          `INSERT INTO members (id, email, google_subject, name, joined_at, seq)
           VALUES (?, ?, ?, ?, ?, ?)`,
          id,
          email,
          email,
          email,
          joinedAt,
          ++seq,
        );
      }
      for (const [kind, ownerId, name] of [
        ["inbox", alexId, null],
        ["personal", alexId, "Personal"],
        ["inbox", samId, null],
        ["shared", null, "Garden"],
      ] as const) {
        sql.exec(
          `INSERT INTO spaces (id, kind, owner_id, name, created_by, created_at, seq)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          newId(),
          kind,
          ownerId,
          name,
          alexId,
          1,
          ++seq,
        );
      }
      sql.exec("UPDATE household SET seq = ?", seq);

      migrate(storage, householdMigrations);
      return seq;
    });
    const alexDevice = await Device.connect(await theHousehold().startSession(alexId));
    const samDevice = await Device.connect(await theHousehold().startSession(samId));
    devices.push(alexDevice, samDevice);
    await Promise.all([alexDevice.welcome(), samDevice.welcome()]);

    const alexSees = spacesIn((await alexDevice.catchUp(before)).flatMap(({ rows }) => rows));
    const samSees = spacesIn((await samDevice.catchUp(before)).flatMap(({ rows }) => rows));

    expect(alexSees.map(({ name, showDone }) => [name, showDone]).sort()).toEqual([
      ["", true],
      ["Budget", true],
      ["Garden", true],
      ["Personal", true],
    ]);
    expect(samSees.map(({ name, showDone }) => [name, showDone]).sort()).toEqual([
      ["", true],
      ["Budget", true],
      ["Garden", true],
    ]);
  });
});
