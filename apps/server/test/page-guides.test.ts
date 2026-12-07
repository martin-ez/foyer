import { reset, runInDurableObject } from "cloudflare:test";
import { a4Portrait, dayPageId, itemPageId, newId } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Page, PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { ChangeResult, Row } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it } from "vitest";
import { theHousehold } from "../src/household";
import { householdMigrations, migrate } from "../src/migrations";
import {
  Device,
  idOf,
  itemCreate,
  madeAt,
  pageCreate,
  pageSetGuides,
  signIn,
  spaceCreate,
  strokeAdd,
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

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

function pagesIn(rows: Row[]): Page[] {
  return rows.flatMap(({ row }) => (row.case === "page" ? [row.value] : []));
}

async function pageSeenBy(device: Device, pageId: string): Promise<Page | undefined> {
  const rows = (await device.catchUp()).flatMap(({ rows }) => rows);
  return pagesIn(rows).find(({ id }) => id === pageId);
}

async function newSpace(device: Device, kind = SpaceKind.SHARED): Promise<string> {
  const create = spaceCreate({ name: kind === SpaceKind.SHARED ? "Home" : "Mine", kind });
  await device.push(create);
  await device.updates();
  return idOf(create);
}

async function newItem(device: Device, spaceId: string, kind = ItemKind.NOTE): Promise<string> {
  const create = itemCreate({ spaceId, kind, title: "Garden plans" });
  await device.push(create);
  await device.updates();
  return idOf(create);
}

function firstPage(itemId: string, guides?: string) {
  return { pageId: itemPageId(itemId), kind: PageKind.ITEM, itemId, ...a4Portrait, guides };
}

async function noteWithPage(device: Device, guides = "dots", spaceId?: string) {
  const noteId = await newItem(device, spaceId ?? (await newSpace(device)));
  const pageId = itemPageId(noteId);
  await device.push(pageCreate(firstPage(noteId, guides)));
  await device.updates();
  return { noteId, pageId };
}

describe("a new page's guides", () => {
  it("makes an item's page with the guides it's sent, for every device that sees it", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSpace(alexDevice);
    const noteId = await newItem(alexDevice, spaceId);
    await samDevice.updates();

    const committed = await alexDevice.push(pageCreate(firstPage(noteId, "grid")));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      expect(pagesIn(await device.updates())).toEqual([
        expect.objectContaining({ id: itemPageId(noteId), guides: "grid" }),
      ]);
    }
  });

  it("keeps each kind of guides on a task's body page as well as a note's", async () => {
    const device = await connect(alex);
    const spaceId = await newSpace(device);

    for (const guides of ["blank", "dots", "grid", "lines"]) {
      const taskId = await newItem(device, spaceId, ItemKind.TASK);
      await device.push(pageCreate(firstPage(taskId, guides)));

      expect((await pageSeenBy(device, itemPageId(taskId)))?.guides).toBe(guides);
    }
  });

  it("makes a page blank when it's sent no guides, or guides the household doesn't know", async () => {
    const device = await connect(alex);
    const spaceId = await newSpace(device);
    const plain = await newItem(device, spaceId);
    const unknown = await newItem(device, spaceId);

    const committed = await device.push(
      pageCreate(firstPage(plain)),
      pageCreate(firstPage(unknown, "hexagons")),
    );

    expect(committed.results.map(resultOf)).toEqual([{ committed: true }, { committed: true }]);
    expect((await pageSeenBy(device, itemPageId(plain)))?.guides).toBe("blank");
    expect((await pageSeenBy(device, itemPageId(unknown)))?.guides).toBe("blank");
  });

  it("ignores the guides sent for a calendar page, which prints its own layout", async () => {
    const device = await connect(alex);
    const pageId = dayPageId("2026-12-07");

    await device.push(pageCreate({ pageId, kind: PageKind.DAY, ...a4Portrait, guides: "grid" }));

    expect((await pageSeenBy(device, pageId))?.guides).toBe("blank");
  });

  it("keeps the guides of the first device to make a page when two make it offline", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSpace(alexDevice);
    const noteId = await newItem(alexDevice, spaceId);

    await samDevice.push(pageCreate(firstPage(noteId, "lines"), { at: madeAt(Date.now() - 5000) }));
    const later = await alexDevice.push(pageCreate(firstPage(noteId, "grid")));

    expect(resultOf(later.results[0])).toEqual({ committed: true });
    expect((await pageSeenBy(alexDevice, itemPageId(noteId)))?.guides).toBe("lines");
  });
});

describe("changing a page's guides", () => {
  it("changes them for every device that sees the page", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const { pageId } = await noteWithPage(alexDevice, "dots");
    await samDevice.updates();

    const committed = await samDevice.push(pageSetGuides(pageId, "lines"));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      expect(pagesIn(await device.updates())).toEqual([
        expect.objectContaining({ id: pageId, guides: "lines" }),
      ]);
      expect((await pageSeenBy(device, pageId))?.guides).toBe("lines");
    }
  });

  it("keeps the change made last, by the device's clock", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const now = Date.now();
    const noteId = await newItem(alexDevice, await newSpace(alexDevice));
    const pageId = itemPageId(noteId);
    await alexDevice.push(pageCreate(firstPage(noteId, "blank"), { at: madeAt(now - 10_000) }));

    await alexDevice.push(pageSetGuides(pageId, "grid", { at: madeAt(now - 1000) }));
    const earlier = await samDevice.push(
      pageSetGuides(pageId, "lines", { at: madeAt(now - 2000) }),
    );

    expect(resultOf(earlier.results[0])).toEqual({ committed: true });
    expect((await pageSeenBy(samDevice, pageId))?.guides).toBe("grid");
  });

  it("moves nothing on the page, nor when the page last changed", async () => {
    const device = await connect(alex);
    const { pageId } = await noteWithPage(device, "dots");
    const stroke = strokeAdd({ pageId });
    await device.push(stroke);
    const before = await pageSeenBy(device, pageId);

    await device.push(pageSetGuides(pageId, "grid"));

    const after = await pageSeenBy(device, pageId);
    expect(after?.guides).toBe("grid");
    expect(after?.changedAt).toEqual(before?.changedAt);
    expect(before?.changedAt).toBeDefined();
  });

  it("refuses guides the household doesn't know", async () => {
    const device = await connect(alex);
    const { pageId } = await noteWithPage(device, "dots");

    const committed = await device.push(pageSetGuides(pageId, "hexagons"));

    expect(resultOf(committed.results[0])).toEqual({ refused: "There are no such guides." });
    expect((await pageSeenBy(device, pageId))?.guides).toBe("dots");
  });

  it("refuses to change a calendar page's guides", async () => {
    const device = await connect(alex);
    const pageId = dayPageId("2026-12-07");
    await device.push(pageCreate({ pageId, kind: PageKind.DAY, ...a4Portrait }));

    const committed = await device.push(pageSetGuides(pageId, "grid"));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "A calendar page's guides can't be changed.",
    });
  });

  it("refuses a page that hasn't been made, or that the member doesn't see", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const personal = await newSpace(alexDevice, SpaceKind.PERSONAL);
    const { pageId } = await noteWithPage(alexDevice, "dots", personal);
    const unmade = itemPageId(await newItem(alexDevice, personal));

    const results = [
      await alexDevice.push(pageSetGuides(unmade, "grid")),
      await alexDevice.push(pageSetGuides(newId(), "grid")),
      await samDevice.push(pageSetGuides(pageId, "grid")),
    ];

    for (const pushed of results) {
      expect(resultOf(pushed.results[0])).toEqual({ refused: "There's no such page." });
    }
    expect((await pageSeenBy(alexDevice, pageId))?.guides).toBe("dots");
  });
});

describe("pages made before pages had guides", () => {
  it("are blank", async () => {
    const [memberId, spaceId, noteId] = [newId(), newId(), newId()];
    await runInDurableObject(theHousehold(), async (_, { storage }) => {
      await storage.deleteAll();
      const guides = householdMigrations.findIndex((migration) =>
        String(migration).includes("ADD COLUMN guides TEXT"),
      );
      migrate(storage, householdMigrations.slice(0, guides));
      const { sql } = storage;
      sql.exec(
        `INSERT INTO members (id, email, google_subject, name, joined_at, seq)
         VALUES (?, ?, ?, ?, 1, 1)`,
        memberId,
        alex,
        alex,
        alex,
      );
      sql.exec(
        `INSERT INTO spaces (id, kind, name, created_by, created_at, seq)
         VALUES (?, 'shared', 'Home', ?, 1, 2)`,
        spaceId,
        memberId,
      );
      sql.exec(
        `INSERT INTO items (id, kind, space_id, title, description, created_by, created_at, seq,
           space_at, space_change_id, title_at, title_change_id, description_at,
           description_change_id, date_at, date_change_id)
         VALUES (?, 'note', ?, 'Garden plans', '', ?, 1, 3, 1, '', 1, '', 1, '', 1, '')`,
        noteId,
        spaceId,
        memberId,
      );
      sql.exec(
        `INSERT INTO pages (id, kind, item_id, width, height, created_by, created_at, seq)
         VALUES (?, 'item', ?, ?, ?, ?, 1, 4)`,
        itemPageId(noteId),
        noteId,
        a4Portrait.width,
        a4Portrait.height,
        memberId,
      );
      sql.exec("UPDATE household SET seq = 4");
      migrate(storage, householdMigrations);
    });

    const device = await Device.connect(await theHousehold().startSession(memberId));
    devices.push(device);
    await device.welcome();

    expect((await pageSeenBy(device, itemPageId(noteId)))?.guides).toBe("blank");
  });
});
