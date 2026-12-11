import { reset } from "cloudflare:test";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { a4Portrait, dayPageId, itemPageId, newId } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { type ChangeResult, type Row, RowKind } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import { connectGoogle, work } from "./calendar-helpers";
import {
  Device,
  idOf,
  itemCreate,
  itemDelete,
  itemMove,
  itemSetDate,
  itemSetParent,
  itemSetTitle,
  pageCreate,
  pageDelete,
  signIn,
  spaceCreate,
  spaceSetArchived,
  stickerPlace,
  strokeAdd,
  textBlockCreate,
  textGroupCreate,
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
  fakeGoogle.reset();
  await reset();
});

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

async function caughtUp(device: Device): Promise<Row[]> {
  return (await device.catchUp()).flatMap(({ rows }) => rows);
}

async function spaceOwnedBy(device: Device, kind: SpaceKind): Promise<string> {
  const spaces = (await caughtUp(device)).flatMap(({ row }) =>
    row.case === "space" ? [row.value] : [],
  );
  return spaces.find((space) => space.kind === kind)?.id ?? "";
}

async function newSharedSpace(device: Device, name = "Home"): Promise<string> {
  const create = spaceCreate({ name, kind: SpaceKind.SHARED });
  await device.push(create);
  await device.updates();
  return idOf(create);
}

async function newItem(
  device: Device,
  spaceId: string,
  kind = ItemKind.NOTE,
  title = "Note, 30 November 2026",
): Promise<string> {
  const create = itemCreate({ spaceId, kind, title });
  await device.push(create);
  await device.updates();
  return idOf(create);
}

function firstPage(itemId: string) {
  return { pageId: itemPageId(itemId), kind: PageKind.ITEM, itemId, ...a4Portrait };
}

function addedPage(itemId: string, pageId = newId()) {
  return { pageId, kind: PageKind.ITEM, itemId, ...a4Portrait };
}

function idsOf(rows: Row[], kind: "item" | "page" | "sticker" | "textGroup" | "textBlock") {
  return rows.flatMap(({ row }) => (row.case === kind ? [row.value.id] : []));
}

function deletedIn(rows: Row[], kind: RowKind): string[] {
  return rows.flatMap(({ row }) =>
    row.case === "deleted" && row.value.kind === kind ? [row.value.id] : [],
  );
}

describe("making notes", () => {
  it("makes a note in a space, for every device that sees the space", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    await samDevice.updates();

    const create = itemCreate({ spaceId: home, kind: ItemKind.NOTE, title: "Gift ideas" });
    const committed = await alexDevice.push(create);

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      const rows = await device.updates();
      expect(rows.map(({ row }) => row.case === "item" && row.value)).toEqual([
        expect.objectContaining({
          id: idOf(create),
          kind: ItemKind.NOTE,
          spaceId: home,
          title: "Gift ideas",
          date: "",
        }),
      ]);
    }
  });

  it("renames a note", async () => {
    const device = await connect(alex);
    const note = await newItem(device, await spaceOwnedBy(device, SpaceKind.PERSONAL));

    const committed = await device.push(itemSetTitle(note, "Recipes"));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    const rows = await device.updates();
    expect(rows.map(({ row }) => row.case === "item" && row.value.title)).toEqual(["Recipes"]);
  });

  it("makes a note untitled, with its title empty on every device", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    await samDevice.updates();

    const create = itemCreate({ spaceId: home, kind: ItemKind.NOTE, title: "  " });
    const committed = await alexDevice.push(create);

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      const rows = await device.updates();
      expect(rows.map(({ row }) => row.case === "item" && row.value)).toEqual([
        expect.objectContaining({ id: idOf(create), kind: ItemKind.NOTE, title: "" }),
      ]);
    }
  });

  it("makes a titled note untitled again when its title is cleared, and titles it again", async () => {
    const device = await connect(alex);
    const note = await newItem(device, await spaceOwnedBy(device, SpaceKind.PERSONAL));

    const cleared = await device.push(itemSetTitle(note, " "));
    const clearedRows = await device.updates();
    const titled = await device.push(itemSetTitle(note, "Recipes"));

    expect(resultOf(cleared.results[0])).toEqual({ committed: true });
    expect(clearedRows.map(({ row }) => row.case === "item" && row.value.title)).toEqual([""]);
    expect(resultOf(titled.results[0])).toEqual({ committed: true });
    const rows = await device.updates();
    expect(rows.map(({ row }) => row.case === "item" && row.value.title)).toEqual(["Recipes"]);
  });

  it("refuses a note with a date", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);

    const committed = await device.push(
      itemCreate({ spaceId: inbox, kind: ItemKind.NOTE, date: "2026-11-30" }),
    );

    expect(resultOf(committed.results[0])).toEqual({ refused: "A note has no date." });
    expect(await device.updates()).toEqual([]);
  });

  it("refuses to date a note", async () => {
    const device = await connect(alex);
    const note = await newItem(device, await spaceOwnedBy(device, SpaceKind.INBOX));

    const committed = await device.push(itemSetDate(note, "2026-11-30"));

    expect(resultOf(committed.results[0])).toEqual({ refused: "A note has no date." });
    expect(await device.updates()).toEqual([]);
  });

  it("refuses a note's sticker on a calendar page", async () => {
    const device = await connect(alex);
    const note = await newItem(device, await spaceOwnedBy(device, SpaceKind.INBOX));
    const pageId = dayPageId("2026-11-30");
    await device.push(pageCreate({ pageId, kind: PageKind.DAY, ...a4Portrait }));
    await device.updates();

    const committed = await device.push(
      stickerPlace({ pageId, itemId: note, kind: StickerKind.NOTE, occurrence: "2026-11-30" }),
    );

    expect(resultOf(committed.results[0])).toEqual({
      refused: "Only tasks and events go on calendar pages for now.",
    });
  });
});

describe("a note's pages", () => {
  it("makes its first page, named by the note, and pages added after it, each with its own id", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const note = await newItem(alexDevice, await newSharedSpace(alexDevice));
    await samDevice.updates();
    const second = addedPage(note);

    const committed = await alexDevice.push(pageCreate(firstPage(note)), pageCreate(second));

    expect(committed.results.map(resultOf)).toEqual([{ committed: true }, { committed: true }]);
    for (const device of [alexDevice, samDevice]) {
      const rows = await device.updates();
      expect(rows.map(({ row }) => row.case === "page" && row.value)).toEqual([
        expect.objectContaining({ id: itemPageId(note), kind: PageKind.ITEM, itemId: note }),
        expect.objectContaining({ id: second.pageId, kind: PageKind.ITEM, itemId: note }),
      ]);
    }
  });

  it("keeps both pages when two devices add a page offline", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const note = await newItem(alexDevice, await newSharedSpace(alexDevice));
    await samDevice.updates();
    const alexs = addedPage(note);
    const sams = addedPage(note);

    await alexDevice.push(pageCreate(alexs));
    await samDevice.push(pageCreate(sams));

    const pages = idsOf(await caughtUp(samDevice), "page");
    expect(pages.sort()).toEqual([alexs.pageId, sams.pageId].sort());
  });

  it("sends a page added to a personal note only to its owner's devices", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const note = await newItem(alexDevice, await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL));

    await alexDevice.push(pageCreate(addedPage(note)));

    expect(idsOf(await alexDevice.updates(), "page")).toHaveLength(1);
    expect(await samDevice.updates()).toEqual([]);
    expect(idsOf(await caughtUp(samDevice), "page")).toEqual([]);
  });

  it("has no effect when the page is made again", async () => {
    const device = await connect(alex);
    const note = await newItem(device, await spaceOwnedBy(device, SpaceKind.INBOX));
    const page = addedPage(note);
    await device.push(pageCreate(page));
    await device.updates();

    const committed = await device.push(pageCreate(page));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    expect(idsOf(await device.updates(), "page")).toEqual([page.pageId]);
    expect(idsOf(await caughtUp(device), "page")).toEqual([page.pageId]);
  });

  it("refuses a page added to a task", async () => {
    const device = await connect(alex);
    const task = await newItem(device, await spaceOwnedBy(device, SpaceKind.INBOX), ItemKind.TASK);

    const committed = await device.push(pageCreate(addedPage(task)));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "Only a note has pages added to it.",
    });
    expect(await device.updates()).toEqual([]);
  });

  it("refuses a page added to an event", async () => {
    const { token } = await signIn(alex);
    const device = await connect(alex);
    await connectGoogle(token);
    await work();
    const personal = await spaceOwnedBy(device, SpaceKind.PERSONAL);
    const dinner = itemCreate({
      spaceId: personal,
      kind: ItemKind.EVENT,
      startsAt: timestampFromMs(Date.parse("2026-11-20T19:00:00Z")),
      endsAt: timestampFromMs(Date.parse("2026-11-20T21:00:00Z")),
    });
    await device.push(dinner);
    await device.updates();

    const committed = await device.push(pageCreate(addedPage(idOf(dinner))));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "Only a note has pages added to it.",
    });
  });

  it("refuses a page added to a note with the id of another note's page", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const recipes = await newItem(device, inbox);
    const ideas = await newItem(device, inbox);
    const page = addedPage(recipes);
    await device.push(pageCreate(page));
    await device.updates();

    const committed = await device.push(pageCreate(addedPage(ideas, page.pageId)));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "A page with this id already exists.",
    });
  });

  it("refuses an item's page named neither by its item nor by a new id", async () => {
    const device = await connect(alex);
    const note = await newItem(device, await spaceOwnedBy(device, SpaceKind.INBOX));

    const committed = await device.push(pageCreate(addedPage(note, `page:${newId()}`)));

    expect(resultOf(committed.results[0])).toEqual({
      refused:
        "An item's first page must be named by its item, as in “item:<item id>”, and a page added to a note by a UUID version 7.",
    });
  });

  it("takes a sticker on a page added to a note, as a reference", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const note = await newItem(device, inbox);
    const task = await newItem(device, inbox, ItemKind.TASK);
    const page = addedPage(note);
    await device.push(pageCreate(page), itemSetParent(task, note));
    await device.updates();

    const committed = await device.push(stickerPlace({ pageId: page.pageId, itemId: task }));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
  });

  it("holds the stickers of the items under the note on its first page", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const note = await newItem(device, inbox);
    const task = await newItem(device, inbox, ItemKind.TASK);
    await device.push(itemSetParent(task, note), pageCreate(firstPage(note)));
    await device.updates();

    const committed = await device.push(stickerPlace({ pageId: itemPageId(note), itemId: task }));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
  });
});

describe("deleting a page added to a note", () => {
  async function noteWithPage(device: Device, spaceId: string) {
    const note = await newItem(device, spaceId);
    const page = addedPage(note);
    const group = textGroupCreate({ pageId: page.pageId });
    const block = textBlockCreate({ groupId: idOf(group) });
    await device.push(pageCreate(page), group, block, strokeAdd({ pageId: page.pageId }));
    await device.updates();
    return { note, pageId: page.pageId, groupId: idOf(group), blockId: idOf(block) };
  }

  it("deletes it with its text and ink, for every device that sees the note", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const { pageId, groupId, blockId } = await noteWithPage(alexDevice, home);
    await samDevice.updates();

    const committed = await samDevice.push(pageDelete(pageId));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      const rows = await device.updates();
      expect(deletedIn(rows, RowKind.PAGE)).toEqual([pageId]);
      expect(deletedIn(rows, RowKind.TEXT_GROUP)).toEqual([groupId]);
      expect(deletedIn(rows, RowKind.TEXT_BLOCK)).toEqual([blockId]);
    }
    const rows = await caughtUp(samDevice);
    expect(idsOf(rows, "page")).toEqual([]);
    expect(idsOf(rows, "textGroup")).toEqual([]);
    const ink = (await samDevice.catchUpInk(pageId)).flatMap((reply) => reply.rows);
    expect(ink).toEqual([]);
  });

  it("has no effect when it's deleted again, or made again after", async () => {
    const device = await connect(alex);
    const { note, pageId } = await noteWithPage(
      device,
      await spaceOwnedBy(device, SpaceKind.INBOX),
    );
    await device.push(pageDelete(pageId));
    await device.updates();

    const committed = await device.push(pageDelete(pageId), pageCreate(addedPage(note, pageId)));

    expect(committed.results.map(resultOf)).toEqual([{ committed: true }, { committed: true }]);
    expect(idsOf(await caughtUp(device), "page")).toEqual([]);
  });

  it("refuses a note's first page", async () => {
    const device = await connect(alex);
    const note = await newItem(device, await spaceOwnedBy(device, SpaceKind.INBOX));
    await device.push(pageCreate(firstPage(note)));
    await device.updates();

    const committed = await device.push(pageDelete(itemPageId(note)));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "A note's first page can't be deleted.",
    });
  });

  it.each([
    ["a day page", async () => dayPageId("2026-11-30")],
    [
      "a task's body page",
      async (device: Device, inbox: string) =>
        itemPageId(await newItem(device, inbox, ItemKind.TASK)),
    ],
  ])("refuses %s", async (_, pageOf) => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const pageId = await pageOf(device, inbox);
    const [kind = "", id = ""] = pageId.split(":");
    const page = kind === "day" ? { pageId, kind: PageKind.DAY, ...a4Portrait } : firstPage(id);
    await device.push(pageCreate(page));
    await device.updates();

    const committed = await device.push(pageDelete(pageId));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "Only a page added to a note can be deleted.",
    });
  });

  it("refuses a page of a note the member doesn't see, as if it didn't exist", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const { pageId } = await noteWithPage(
      alexDevice,
      await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL),
    );

    const committed = await samDevice.push(pageDelete(pageId));

    expect(resultOf(committed.results[0])).toEqual({ refused: "There's no such page." });
    expect(await alexDevice.updates()).toEqual([]);
  });

  it("refuses a page in an archived space", async () => {
    const device = await connect(alex);
    const home = await newSharedSpace(device);
    const { pageId } = await noteWithPage(device, home);
    await device.push(spaceSetArchived(home, true));
    await device.updates();

    const committed = await device.push(pageDelete(pageId));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "This space is archived. Restore it to change it.",
    });
  });
});

describe("deleting and moving notes", () => {
  it("deletes a note with all its pages and what's on them", async () => {
    const device = await connect(alex);
    const note = await newItem(device, await spaceOwnedBy(device, SpaceKind.INBOX));
    const added = addedPage(note);
    const group = textGroupCreate({ pageId: added.pageId });
    await device.push(pageCreate(firstPage(note)), pageCreate(added), group);
    await device.updates();

    await device.push(itemDelete(note));

    const rows = await device.updates();
    expect(deletedIn(rows, RowKind.PAGE).sort()).toEqual([itemPageId(note), added.pageId].sort());
    expect(deletedIn(rows, RowKind.TEXT_GROUP)).toEqual([idOf(group)]);
    expect(idsOf(await caughtUp(device), "page")).toEqual([]);
  });

  it("moves a note's pages with it to another space", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const note = await newItem(alexDevice, await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL));
    const added = addedPage(note);
    await alexDevice.push(pageCreate(firstPage(note)), pageCreate(added));
    await alexDevice.updates();
    const home = await newSharedSpace(alexDevice);
    await samDevice.updates();

    await alexDevice.push(itemMove(note, home));

    const rows = await samDevice.updates();
    expect(idsOf(rows, "item")).toEqual([note]);
    expect(idsOf(rows, "page").sort()).toEqual([itemPageId(note), added.pageId].sort());
  });

  it("gives a note moved to the top of its space, when its parent is deleted, no sticker there", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newItem(device, inbox, ItemKind.TASK);
    const note = await newItem(device, inbox);
    await device.push(itemSetParent(note, party));
    await device.updates();

    await device.push(itemDelete(party));

    const rows = await device.updates();
    expect(rows.flatMap(({ row }) => (row.case === "item" ? [row.value] : []))).toEqual([
      expect.objectContaining({ id: note, parentId: "" }),
    ]);
    expect(idsOf(rows, "sticker")).toEqual([]);
  });
});
