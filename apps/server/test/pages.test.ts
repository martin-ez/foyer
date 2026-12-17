import { reset, runInDurableObject } from "cloudflare:test";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  a4Portrait,
  dayPageId,
  itemPageId,
  monthPageSize,
  newId,
  weekPageSize,
} from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { ChangeResult, Row } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { theHousehold } from "../src/household";
import { householdMigrations } from "../src/migrations";
import {
  type ChangeInit,
  Device,
  idOf,
  itemCreate,
  itemDelete,
  madeAt,
  pageCreate,
  signIn,
  spaceCreate,
  stickerMove,
  stickerPlace,
  stickerRemove,
  strokeAdd,
  strokeErase,
  textBlockCreate,
  textChange,
  textGroupCreate,
  together,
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
  vi.useRealTimers();
  for (const device of devices.splice(0)) device.close();
  await reset();
});

function dayPage(date: string) {
  return { pageId: dayPageId(date), kind: PageKind.DAY, ...a4Portrait };
}

function bodyPage(itemId: string) {
  return { pageId: itemPageId(itemId), kind: PageKind.ITEM, itemId, ...a4Portrait };
}

async function newNote(device: Device, spaceId: string): Promise<string> {
  const create = itemCreate({ spaceId, kind: ItemKind.NOTE });
  await device.push(create);
  await device.updates();
  return idOf(create);
}

async function newTask(device: Device, spaceId: string): Promise<string> {
  const create = itemCreate({ spaceId });
  await device.push(create);
  await device.updates();
  return idOf(create);
}

function pagesIn(rows: Row[]) {
  return rows.flatMap(({ row }) =>
    row.case === "page"
      ? [{ id: row.value.id, width: row.value.width, height: row.value.height }]
      : [],
  );
}

async function pagesCaughtUpBy(device: Device) {
  return pagesIn((await device.catchUp()).flatMap(({ rows }) => rows));
}

async function spaceOwnedBy(device: Device, kind: SpaceKind): Promise<string> {
  const rows = (await device.catchUp()).flatMap(({ rows }) => rows);
  const space = rows.flatMap(({ row }) => (row.case === "space" ? [row.value] : []));
  return space.find((each) => each.kind === kind)?.id ?? "";
}

async function newSharedSpace(device: Device): Promise<string> {
  const create = spaceCreate({ name: "Home", kind: SpaceKind.SHARED });
  await device.push(create);
  await device.updates();
  return create.change?.case === "spaceCreate" ? (create.change.value.spaceId ?? "") : "";
}

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

describe("creating pages", () => {
  it("creates a day page and sends it to every member's devices", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    await alexDevice.updates();

    const committed = await alexDevice.push(pageCreate(dayPage("2026-11-17")));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      const rows = await device.updates();
      expect(rows.map(({ row }) => row.case === "page" && row.value)).toEqual([
        expect.objectContaining({
          id: "day:2026-11-17",
          kind: PageKind.DAY,
          itemId: "",
          ...a4Portrait,
        }),
      ]);
    }
  });

  it("creates month and week pages, named by their month and their Monday", async () => {
    const device = await connect(alex);

    const committed = await device.push(
      pageCreate({ pageId: "month:2026-11", kind: PageKind.MONTH, ...monthPageSize("2026-11") }),
      pageCreate({ pageId: "week:2026-11-16", kind: PageKind.WEEK, ...weekPageSize }),
    );

    expect(committed.results.map(resultOf)).toEqual([{ committed: true }, { committed: true }]);
    expect(await pagesCaughtUpBy(device)).toEqual([
      { id: "month:2026-11", ...monthPageSize("2026-11") },
      { id: "week:2026-11-16", ...weekPageSize },
    ]);
  });

  it("keeps one calendar page when two devices create it offline, as the first made it", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    await alexDevice.updates();
    await alexDevice.push(pageCreate(dayPage("2026-11-17")));
    await Promise.all([alexDevice.updates(), samDevice.updates()]);

    const earlier = madeAt(Date.now() - 60_000);
    const sameDay = { ...dayPage("2026-11-17"), ...weekPageSize };
    const committed = await samDevice.push(pageCreate(sameDay, { at: earlier }));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    const asItIs = { id: "day:2026-11-17", ...a4Portrait };
    expect(pagesIn(await samDevice.updates())).toEqual([asItIs]);
    expect(await alexDevice.updates()).toEqual([]);
    expect(await pagesCaughtUpBy(samDevice)).toEqual([asItIs]);
  });
});

describe("a note's first page", () => {
  it("creates a note's first page, named by its note, for every device that sees the note", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const itemId = await newNote(alexDevice, await newSharedSpace(alexDevice));
    await samDevice.updates();

    const committed = await samDevice.push(pageCreate(bodyPage(itemId)));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      const rows = await device.updates();
      expect(rows.map(({ row }) => row.case === "page" && row.value)).toEqual([
        expect.objectContaining({
          id: `item:${itemId}`,
          kind: PageKind.ITEM,
          itemId,
          ...a4Portrait,
        }),
      ]);
      expect(await pagesCaughtUpBy(device)).toEqual([{ id: `item:${itemId}`, ...a4Portrait }]);
    }
  });

  it("sends a personal note's first page only to its owner's devices", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const itemId = await newNote(alexDevice, await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL));

    await alexDevice.push(pageCreate(bodyPage(itemId)));

    expect(pagesIn(await alexDevice.updates())).toHaveLength(1);
    expect(await samDevice.updates()).toEqual([]);
    expect(await pagesCaughtUpBy(samDevice)).toEqual([]);
  });

  it("keeps one first page when two devices create it offline", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const itemId = await newNote(alexDevice, await newSharedSpace(alexDevice));
    await samDevice.updates();

    await alexDevice.push(pageCreate(bodyPage(itemId)));
    const committed = await samDevice.push(pageCreate(bodyPage(itemId)));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    const page = { id: itemPageId(itemId), ...a4Portrait };
    expect(await pagesCaughtUpBy(alexDevice)).toEqual([page]);
    expect(await pagesCaughtUpBy(samDevice)).toEqual([page]);
  });

  it("refuses a first page of a note the member doesn't see, as if it didn't exist", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const itemId = await newNote(alexDevice, await spaceOwnedBy(alexDevice, SpaceKind.INBOX));

    const committed = await samDevice.push(pageCreate(bodyPage(itemId)));

    expect(resultOf(committed.results[0])).toEqual({ refused: "There's no such item." });
    expect(await alexDevice.updates()).toEqual([]);
  });

  it("has no effect for a deleted note", async () => {
    const device = await connect(alex);
    const itemId = await newNote(device, await spaceOwnedBy(device, SpaceKind.INBOX));
    await device.push(itemDelete(itemId));
    await device.updates();

    const committed = await device.push(pageCreate(bodyPage(itemId)));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    expect(await device.updates()).toEqual([]);
    expect(await pagesCaughtUpBy(device)).toEqual([]);
  });

  it("refuses a page for a task, which opens as its document", async () => {
    const device = await connect(alex);
    const task = await newTask(device, await spaceOwnedBy(device, SpaceKind.INBOX));

    const committed = await device.push(pageCreate(bodyPage(task)));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "Only a note has pages: a task or an event opens as its document.",
    });
    expect(await device.updates()).toEqual([]);
  });
});

describe("who receives pages", () => {
  it("sends a shared space's items' pages to every member, and a personal space's to its owner only", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const personal = await newNote(alexDevice, await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL));
    const inbox = await newNote(alexDevice, await spaceOwnedBy(alexDevice, SpaceKind.INBOX));
    const shared = await newNote(alexDevice, await newSharedSpace(alexDevice));
    await samDevice.updates();

    await alexDevice.push(
      pageCreate(bodyPage(personal)),
      pageCreate(bodyPage(inbox)),
      pageCreate(bodyPage(shared)),
    );

    const own = [itemPageId(personal), itemPageId(inbox), itemPageId(shared)];
    expect(pagesIn(await alexDevice.updates()).map(({ id }) => id)).toEqual(own);
    expect(pagesIn(await samDevice.updates()).map(({ id }) => id)).toEqual([itemPageId(shared)]);
    expect((await pagesCaughtUpBy(alexDevice)).map(({ id }) => id)).toEqual(own);
    expect((await pagesCaughtUpBy(samDevice)).map(({ id }) => id)).toEqual([itemPageId(shared)]);
  });

  it("sends calendar pages to every member when they catch up, members who join later included", async () => {
    const alexDevice = await connect(alex);
    await alexDevice.push(pageCreate(dayPage("2026-11-17")));

    const samDevice = await connect(sam);

    expect(await pagesCaughtUpBy(samDevice)).toEqual([{ id: "day:2026-11-17", ...a4Portrait }]);
  });
});

describe("refused pages", () => {
  const notAKind = "A page must be a month, week, day or item page.";

  it.each([
    [
      "a page of no kind",
      () => ({ ...dayPage("2026-11-17"), kind: PageKind.UNSPECIFIED }),
      notAKind,
    ],
    [
      "a space's page, which spaces no longer have",
      () => ({ pageId: `space:${newId()}:1`, kind: 4 as PageKind, ...a4Portrait }),
      notAKind,
    ],
    [
      "a day page named by a day that doesn't exist",
      () => dayPage("2026-02-30"),
      "A day's page must be named by its date, as in “day:2026-11-14”.",
    ],
    [
      "a day page named as another kind",
      () => ({ ...dayPage("2026-11-17"), pageId: "week:2026-11-17" }),
      "A day's page must be named by its date, as in “day:2026-11-14”.",
    ],
    [
      "a week page not named by a day",
      () => ({ pageId: "week:2026-11", kind: PageKind.WEEK, ...weekPageSize }),
      "A week's page must be named by its Monday, as in “week:2026-11-16”.",
    ],
    [
      "a week page named by a day that isn't a Monday",
      () => ({ pageId: "week:2026-11-17", kind: PageKind.WEEK, ...weekPageSize }),
      "A week's page must be named by its Monday, as in “week:2026-11-16”.",
    ],
    [
      "a month page named by a month that doesn't exist",
      () => ({ pageId: "month:2026-13", kind: PageKind.MONTH, ...weekPageSize }),
      "A month's page must be named by its month, as in “month:2026-11”.",
    ],
    [
      "a calendar page with an item",
      () => ({ ...dayPage("2026-11-17"), itemId: newId() }),
      "Only item pages have an item.",
    ],
    [
      "a body page not named by its item",
      () => ({ ...bodyPage(newId()), pageId: `page:${newId()}` }),
      "An item's first page must be named by its item, as in “item:<item id>”, and a page added to a note by a UUID version 7.",
    ],
    [
      "a body page named after another item",
      () => ({ ...bodyPage(newId()), pageId: itemPageId(newId()) }),
      "An item's first page must be named by its item, as in “item:<item id>”, and a page added to a note by a UUID version 7.",
    ],
    ["a body page of an item that doesn't exist", () => bodyPage(newId()), "There's no such item."],
    [
      "a page with no width",
      () => ({ ...dayPage("2026-11-17"), width: 0 }),
      "A page's width and height must be positive numbers of points.",
    ],
    [
      "a page of endless height",
      () => ({ ...dayPage("2026-11-17"), height: Number.POSITIVE_INFINITY }),
      "A page's width and height must be positive numbers of points.",
    ],
  ])("refuses %s, sending nothing", async (_, page, reason) => {
    const device = await connect(alex);
    await device.catchUp();

    const committed = await device.push(pageCreate(page()));

    expect(resultOf(committed.results[0])).toEqual({ refused: reason });
    expect(await device.updates()).toEqual([]);
  });
});

describe("when a page last changed", () => {
  const minute = 60 * 1000;

  function clockAt(at: number) {
    vi.useFakeTimers({ toFake: ["Date"], now: at });
  }

  function changedAtIn(rows: Row[], pageId: string): number | null | undefined {
    for (const { row } of rows) {
      if (row.case === "page" && row.value.id === pageId) {
        return row.value.changedAt ? timestampMs(row.value.changedAt) : null;
      }
    }
    return undefined;
  }

  it("stamps a page when something is first put on it, and sends it to everyone who sees it", async () => {
    const start = Date.now();
    clockAt(start);
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    await alexDevice.updates();
    const pageId = dayPageId("2026-11-17");

    await alexDevice.push(...together([pageCreate(dayPage("2026-11-17")), strokeAdd({ pageId })]));

    for (const device of [alexDevice, samDevice]) {
      expect(changedAtIn(await device.updates(), pageId)).toBe(start);
    }
  });

  it("moves it on at most once every five minutes while someone writes", async () => {
    const start = Date.now();
    clockAt(start);
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    await alexDevice.updates();
    const pageId = dayPageId("2026-11-18");
    await alexDevice.push(...together([pageCreate(dayPage("2026-11-18")), strokeAdd({ pageId })]));
    await samDevice.updates();

    clockAt(start + 4 * minute);
    const group = textGroupCreate({ pageId });
    await alexDevice.push(...together([group, textBlockCreate({ groupId: idOf(group) })]));
    expect(changedAtIn(await samDevice.updates(), pageId)).toBeUndefined();

    clockAt(start + 6 * minute);
    await alexDevice.push(
      textChange({ case: "textGroupMove", value: { groupId: idOf(group), x: 80, y: 90 } }),
    );
    expect(changedAtIn(await samDevice.updates(), pageId)).toBe(start + 6 * minute);
    const [caughtUp] = (await samDevice.catchUp())
      .flatMap(({ rows }) => rows)
      .filter(({ row }) => row.case === "page" && row.value.id === pageId);
    expect(caughtUp && changedAtIn([caughtUp], pageId)).toBe(start + 6 * minute);
  });

  type Written = {
    pageId: string;
    strokeId: string;
    groupId: string;
    otherGroupId: string;
    blockId: string;
    stickerId: string;
    taskId: string;
  };

  it.each<[string, (written: Written) => ChangeInit]>([
    ["erasing ink", ({ strokeId }) => strokeErase([strokeId])],
    ["sticking a task on it", ({ pageId, taskId }) => stickerPlace({ pageId, itemId: taskId })],
    ["moving a sticker", ({ stickerId }) => stickerMove(stickerId, 120, 140)],
    ["taking a sticker off", ({ stickerId }) => stickerRemove(stickerId)],
    ["writing text", ({ pageId }) => textGroupCreate({ pageId })],
    [
      "moving text",
      ({ groupId }) => textChange({ case: "textGroupMove", value: { groupId, x: 80, y: 90 } }),
    ],
    [
      "resizing text",
      ({ groupId }) => textChange({ case: "textGroupResize", value: { groupId, width: 200 } }),
    ],
    ["deleting text", ({ groupId }) => textChange({ case: "textGroupDelete", value: { groupId } })],
    ["adding a paragraph", ({ groupId }) => textBlockCreate({ groupId, order: "W" })],
    [
      "editing a paragraph",
      ({ blockId }) =>
        textChange({ case: "textBlockEdit", value: { blockId, markdown: "Buy bread" } }),
    ],
    [
      "deleting a paragraph",
      ({ blockId }) => textChange({ case: "textBlockDelete", value: { blockId } }),
    ],
    [
      "moving a paragraph to other text",
      ({ blockId, otherGroupId }) =>
        textChange({
          case: "textBlockMove",
          value: { blockId, groupId: otherGroupId, order: "V" },
        }),
    ],
  ])("counts %s as a change", async (_, change) => {
    const start = Date.now();
    clockAt(start);
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const taskId = await newTask(device, inbox);
    const note = itemCreate({ spaceId: inbox, kind: ItemKind.NOTE, title: "Ideas" });
    const pageId = itemPageId(idOf(note));
    const stroke = strokeAdd({ pageId });
    const group = textGroupCreate({ pageId });
    const block = textBlockCreate({ groupId: idOf(group) });
    const otherGroup = textGroupCreate({ pageId, y: 400 });
    const sticker = stickerPlace({ pageId, itemId: taskId });
    await device.push(
      ...together([note, pageCreate(bodyPage(idOf(note))), stroke, group, block, otherGroup]),
      sticker,
    );
    await device.updates();
    const written: Written = {
      pageId,
      strokeId: idOf(stroke),
      groupId: idOf(group),
      otherGroupId: idOf(otherGroup),
      blockId: idOf(block),
      stickerId: idOf(sticker),
      taskId,
    };

    clockAt(start + 10 * minute);
    await device.push(change(written));

    expect(changedAtIn(await device.updates(), pageId)).toBe(start + 10 * minute);
  });

  it("leaves a page with nothing on it unstamped, as a page added to a note", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const create = itemCreate({ spaceId: inbox, kind: ItemKind.NOTE, title: "Ideas" });
    await device.push(create);
    await device.updates();
    const added = { pageId: newId(), kind: PageKind.ITEM, itemId: idOf(create), ...a4Portrait };

    await device.push(pageCreate(added));

    expect(changedAtIn(await device.updates(), added.pageId)).toBeNull();
  });
});

describe("storage from before pages said when they changed", () => {
  it("stamps each page with the latest time on what's on it, and sends it again", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const note = itemCreate({ spaceId: inbox, kind: ItemKind.NOTE, title: "Ideas" });
    const written = itemPageId(idOf(note));
    const empty = { pageId: newId(), kind: PageKind.ITEM, itemId: idOf(note), ...a4Portrait };
    const group = textGroupCreate(
      { pageId: written },
      { at: madeAt(Date.parse("2026-11-20T10:00:00Z")) },
    );
    await device.push(
      ...together([
        note,
        pageCreate(bodyPage(idOf(note))),
        strokeAdd({ pageId: written, drawnAt: madeAt(Date.parse("2026-11-20T09:00:00Z")) }),
        group,
        textBlockCreate(
          { groupId: idOf(group) },
          { at: madeAt(Date.parse("2026-11-20T09:30:00Z")) },
        ),
      ]),
      pageCreate(empty),
    );
    await device.updates();
    const stampsPages = householdMigrations.find(
      (change) => typeof change === "function" && String(change).includes("ADD COLUMN changed_at"),
    );
    if (typeof stampsPages !== "function") throw new Error("No storage change adds changed_at.");
    const before = await runInDurableObject(theHousehold(), async (_, { storage }) => {
      const { sql } = storage;
      sql.exec("ALTER TABLE pages DROP COLUMN changed_at");
      stampsPages(sql);
      return sql.exec<{ seq: number }>("SELECT seq FROM household").one().seq - 1;
    });

    const rows = (await device.catchUp(before)).flatMap(({ rows }) => rows);
    const pages = rows.flatMap(({ row }) => (row.case === "page" ? [row.value] : []));
    expect(pages.map(({ id, changedAt }) => [id, changedAt && timestampMs(changedAt)])).toEqual([
      [written, Date.parse("2026-11-20T10:00:00Z")],
    ]);
  });
});
