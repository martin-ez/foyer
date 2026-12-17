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
  spaceSetColour,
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

async function colourOf(device: Device, spaceId: string): Promise<string | undefined> {
  return (await spacesSeenBy(device)).find(({ id }) => id === spaceId)?.colour;
}

function coloursByName(spaces: Space[]): Record<string, string> {
  return Object.fromEntries(
    spaces.map(({ kind, name, colour }) => [kind === SpaceKind.INBOX ? "Inbox" : name, colour]),
  );
}

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

describe("a new space's colour", () => {
  it("gives a member who joins no colour for their Inbox, and the first colour for Personal", async () => {
    const device = await connect(alex);

    expect(coloursByName(await spacesSeenBy(device))).toEqual({
      Budget: "ochre",
      Inbox: "",
      Personal: "terracotta",
    });
  });

  it("keeps the colour the device sends, and sends it to every member with the space", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    await samDevice.updates();
    const create = spaceCreate({ name: "Home", colour: "teal" });

    await alexDevice.push(create);

    for (const device of [alexDevice, samDevice]) {
      expect(spacesIn(await device.updates())).toEqual([
        expect.objectContaining({ id: idOf(create), colour: "teal" }),
      ]);
    }
  });

  it("gives an empty or unknown colour the first that no space the creator sees uses", async () => {
    const device = await connect(alex);
    const home = spaceCreate({ name: "Home", colour: "" });
    const garden = spaceCreate({ name: "Garden", colour: "red" });

    await device.push(home, garden);

    expect(await colourOf(device, idOf(home))).toBe("sage");
    expect(await colourOf(device, idOf(garden))).toBe("berry");
  });

  it("leaves out archived spaces and other members' personal spaces", async () => {
    const alexDevice = await connect(alex);
    const home = spaceCreate({ name: "Home", colour: "sage" });
    await alexDevice.push(home, spaceSetArchived(idOf(home), true));
    const samDevice = await connect(sam);
    const work = spaceCreate({ name: "Work", colour: "", kind: SpaceKind.PERSONAL });

    await samDevice.push(work);

    expect(coloursByName(await spacesSeenBy(samDevice))).toEqual({
      Budget: "ochre",
      Inbox: "",
      Personal: "terracotta",
      Home: "sage",
      Work: "sage",
    });
  });

  it("gives the colour fewest spaces use once all eight are used, the earliest on a tie", async () => {
    const device = await connect(alex);
    const taken = ["sage", "berry", "slate", "ochre", "plum", "teal", "moss", "terracotta"];
    await device.push(
      ...taken.map((colour, index) => spaceCreate({ name: `Space ${index}`, colour })),
    );
    const next = spaceCreate({ name: "Next", colour: "" });

    await device.push(next);

    expect(await colourOf(device, idOf(next))).toBe("sage");
  });
});

describe("changing a space's colour", () => {
  it("changes a shared space's colour for every member", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const create = spaceCreate({ name: "Home", colour: "sage" });
    await alexDevice.push(create);
    await Promise.all([alexDevice.updates(), samDevice.updates()]);

    const committed = await samDevice.push(spaceSetColour(idOf(create), "plum"));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      expect(spacesIn(await device.updates())).toEqual([
        expect.objectContaining({ id: idOf(create), colour: "plum" }),
      ]);
    }
  });

  it("lets a member change their own personal space's colour", async () => {
    const device = await connect(alex);
    const personal = (await spacesSeenBy(device)).find(
      ({ kind }) => kind === SpaceKind.PERSONAL,
    )?.id;

    const committed = await device.push(spaceSetColour(personal ?? "", "moss"));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    expect(await colourOf(device, personal ?? "")).toBe("moss");
  });

  it("refuses a colour not in the palette, the Inbox, and someone else's personal space", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const alexSpaces = await spacesSeenBy(alexDevice);
    const inbox = alexSpaces.find(({ kind }) => kind === SpaceKind.INBOX)?.id ?? "";
    const personal = alexSpaces.find(({ kind }) => kind === SpaceKind.PERSONAL)?.id ?? "";
    const home = spaceCreate({ name: "Home", colour: "sage" });
    await alexDevice.push(home);

    const byAlex = await alexDevice.push(
      spaceSetColour(idOf(home), "red"),
      spaceSetColour(idOf(home), ""),
      spaceSetColour(inbox, "sage"),
    );
    const bySam = await samDevice.push(spaceSetColour(personal, "sage"));

    expect([...byAlex.results, ...bySam.results].map(resultOf)).toEqual([
      { refused: "There's no such colour." },
      { refused: "There's no such colour." },
      { refused: "The Inbox's colour can't be changed." },
      { refused: "There's no such space." },
    ]);
    expect(await colourOf(alexDevice, idOf(home))).toBe("sage");
  });

  it("keeps the change made last, even when an older one made offline arrives after it", async () => {
    const monday = Date.UTC(2026, 10, 16, 9);
    const tuesday = Date.UTC(2026, 10, 17, 9);
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const create = spaceCreate({ name: "Home", colour: "sage" }, { at: madeAt(monday - 1) });
    await alexDevice.push(create);
    await samDevice.push(spaceSetColour(idOf(create), "teal", { at: madeAt(tuesday) }));
    await Promise.all([alexDevice.settle(), samDevice.settle()]);

    const late = await alexDevice.push(
      spaceSetColour(idOf(create), "plum", { at: madeAt(monday) }),
    );

    expect(resultOf(late.results[0])).toEqual({ committed: true });
    expect(await colourOf(alexDevice, idOf(create))).toBe("teal");
  });

  it("keeps a space's colour when it's archived and restored", async () => {
    const device = await connect(alex);
    const create = spaceCreate({ name: "Home", colour: "ochre" });

    await device.push(
      create,
      spaceSetArchived(idOf(create), true),
      spaceSetArchived(idOf(create), false),
    );

    expect(await colourOf(device, idOf(create))).toBe("ochre");
  });
});

describe("storage from before space colours", () => {
  it("colours shared spaces first, then each member's personal spaces, and sends them again", async () => {
    const [alexId, samId] = [newId(), newId()];
    const before = await runInDurableObject(theHousehold(), async (_, { storage }) => {
      await storage.deleteAll();
      const colours = householdMigrations.findIndex((migration) =>
        String(migration).includes("ADD COLUMN colour TEXT"),
      );
      migrate(storage, householdMigrations.slice(0, colours));
      const { sql } = storage;
      let seq = 0;
      const member = (id: string, email: string, joinedAt: number) =>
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
      const space = (
        kind: string,
        ownerId: string | null,
        name: string | null,
        createdAt: number,
        archived = 0,
      ) =>
        sql.exec(
          `INSERT INTO spaces (id, kind, owner_id, name, created_by, created_at, seq, archived)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          newId(),
          kind,
          ownerId,
          name,
          alexId,
          createdAt,
          ++seq,
          archived,
        );
      member(alexId, alex, 1);
      member(samId, sam, 2);
      space("inbox", alexId, null, 1);
      space("personal", alexId, "Personal", 1);
      space("inbox", samId, null, 2);
      space("personal", samId, "Personal", 2);
      space("shared", null, "Home", 3);
      space("shared", null, "Old flat", 4, 1);
      space("shared", null, "Garden", 5);
      space("personal", samId, "Work", 6);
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

    expect(coloursByName(alexSees)).toEqual({
      Budget: "ochre",
      Inbox: "",
      Personal: "berry",
      Home: "terracotta",
      "Old flat": "sage",
      Garden: "sage",
    });
    expect(coloursByName(samSees)).toEqual({
      Budget: "ochre",
      Inbox: "",
      Personal: "berry",
      Work: "slate",
      Home: "terracotta",
      "Old flat": "sage",
      Garden: "sage",
    });
  });
});
