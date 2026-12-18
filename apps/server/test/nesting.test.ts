import { reset } from "cloudflare:test";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  a4Portrait,
  byPosition,
  fullPageStep,
  itemPageId,
  itemStickerSize,
  newId,
  noteHeadRoom,
  pageMargin,
  stickerGap,
} from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { type ChangeResult, type Row, RowKind } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import { connectGoogle, work } from "./calendar-helpers";
import {
  type ChangeInit,
  Device,
  idOf,
  itemCreate,
  itemDelete,
  itemMove,
  itemSetParent,
  itemSetPosition,
  listLineCreate,
  madeAt,
  pageCreate,
  signIn,
  spaceCreate,
  spaceSetArchived,
  stickerPlace,
  stickerRemove,
  taskTick,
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
  for (const device of devices.splice(0)) device.close();
  fakeGoogle.reset();
  await reset();
});

function itemsIn(rows: Row[]) {
  return rows.flatMap(({ row }) =>
    row.case === "item"
      ? [{ id: row.value.id, spaceId: row.value.spaceId, parentId: row.value.parentId }]
      : [],
  );
}

function pagesIn(rows: Row[]) {
  return rows.flatMap(({ row }) =>
    row.case === "page"
      ? [{ id: row.value.id, kind: row.value.kind, itemId: row.value.itemId }]
      : [],
  );
}

function stickersIn(rows: Row[]) {
  return rows.flatMap(({ row }) => {
    if (row.case !== "sticker") return [];
    const { pageId, itemId, x, y, kind, placedBy } = row.value;
    return [{ pageId, itemId, x, y, kind, placedBy }];
  });
}

function spot(index: number) {
  return noteHeadRoom + index * (itemStickerSize.height + stickerGap);
}

function deletedIn(rows: Row[], kind: RowKind) {
  return rows.flatMap(({ row }) =>
    row.case === "deleted" && row.value.kind === kind ? [row.value.id] : [],
  );
}

async function rowsCaughtUpBy(device: Device, cursor = 0) {
  return (await device.catchUp(cursor)).flatMap(({ rows }) => rows);
}

async function cursorOf(device: Device) {
  return Number((await device.catchUp()).at(-1)?.cursor);
}

async function stickersOfCaughtUpBy(device: Device, itemId: string) {
  return (await rowsCaughtUpBy(device)).flatMap(({ row }) =>
    row.case === "sticker" && row.value.itemId === itemId ? [row.value.id] : [],
  );
}

async function itemAsCaughtUpBy(device: Device, itemId: string) {
  return itemsIn(await rowsCaughtUpBy(device)).find(({ id }) => id === itemId);
}

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

function secondsAgo(seconds: number) {
  return { at: madeAt(Date.now() - seconds * 1000) };
}

async function spaceOwnedBy(device: Device, kind: SpaceKind): Promise<string> {
  const rows = await rowsCaughtUpBy(device);
  const spaces = rows.flatMap(({ row }) => (row.case === "space" ? [row.value] : []));
  return spaces.find((space) => space.kind === kind)?.id ?? "";
}

async function newSharedSpace(device: Device): Promise<string> {
  const create = spaceCreate({ name: "Home", kind: SpaceKind.SHARED });
  await device.push(create);
  await device.updates();
  return idOf(create);
}

function bodyPage(itemId: string) {
  return pageCreate({ pageId: itemPageId(itemId), kind: PageKind.ITEM, itemId, ...a4Portrait });
}

async function bodyPageOf(device: Device, itemId: string) {
  await device.push(bodyPage(itemId));
  return itemPageId(itemId);
}

async function newNote(device: Device, spaceId: string) {
  const create = itemCreate({ spaceId, kind: ItemKind.NOTE }, secondsAgo(60));
  await device.push(create);
  await device.updates();
  return idOf(create);
}

async function newTask(device: Device, spaceId: string, under?: string) {
  const create = itemCreate({ spaceId }, secondsAgo(60));
  await device.push(create);
  if (under) await device.push(itemSetParent(idOf(create), under, secondsAgo(50)));
  await device.updates();
  return idOf(create);
}

describe("putting an item under another", () => {
  it("sends its parent to every device that sees it, and takes it out again", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const party = await newTask(alexDevice, home);
    const cake = await newTask(alexDevice, home);
    await samDevice.updates();

    const committed = await samDevice.push(itemSetParent(cake, party, secondsAgo(20)));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    const under = { id: cake, spaceId: home, parentId: party };
    for (const device of [alexDevice, samDevice]) {
      expect(itemsIn(await device.updates())).toEqual([under]);
    }

    await alexDevice.push(itemSetParent(cake, "", secondsAgo(10)));

    expect(itemsIn(await samDevice.updates())).toEqual([{ ...under, parentId: "" }]);
  });

  it("leaves the item where it was when placing its sticker on its parent note's page is refused", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const party = await newNote(alexDevice, home);
    const cake = await newTask(alexDevice, home);
    const bodyPage = await bodyPageOf(alexDevice, party);
    await Promise.all([alexDevice.updates(), samDevice.updates()]);

    const committed = await alexDevice.push(
      ...together([
        itemSetParent(cake, party),
        stickerPlace({ pageId: bodyPage, itemId: cake, x: -1 }),
      ]),
    );

    const refused = { refused: "A sticker's top-left corner must be on its page." };
    expect(committed.results.map(resultOf)).toEqual([refused, refused]);
    for (const device of [alexDevice, samDevice]) {
      expect(await device.updates()).toEqual([]);
      const rows = await rowsCaughtUpBy(device);
      expect(itemsIn(rows).find(({ id }) => id === cake)).toEqual({
        id: cake,
        spaceId: home,
        parentId: "",
      });
      expect(stickersIn(rows).filter(({ itemId }) => itemId === cake)).toEqual([]);
    }
  });

  it("nests as deep as people like", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newTask(device, inbox);
    const food = await newTask(device, inbox, party);
    const cake = await newTask(device, inbox, food);

    expect(await itemAsCaughtUpBy(device, cake)).toEqual({
      id: cake,
      spaceId: inbox,
      parentId: food,
    });
  });

  it("keeps the parent set last, by the device's clock, whichever arrives first", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const [party, shopping, cake] = [
      await newTask(device, inbox),
      await newTask(device, inbox),
      await newTask(device, inbox),
    ];
    await device.push(itemSetParent(cake, party, secondsAgo(10)));

    const committed = await device.push(itemSetParent(cake, shopping, secondsAgo(20)));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    expect((await itemAsCaughtUpBy(device, cake))?.parentId).toBe(party);
  });

  it("refuses putting an item under itself, or under an item that's under it", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newTask(device, inbox);
    const food = await newTask(device, inbox, party);
    const cake = await newTask(device, inbox, food);

    const committed = await device.push(
      itemSetParent(party, party),
      itemSetParent(party, food),
      itemSetParent(party, cake),
    );

    const loop = { refused: "An item can't go under itself, or under an item that's under it." };
    expect(committed.results.map(resultOf)).toEqual([loop, loop, loop]);
    expect(await device.updates()).toEqual([]);
  });

  it("refuses the loop two devices make offline, each putting one item under the other", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const party = await newTask(alexDevice, home);
    const cake = await newTask(alexDevice, home);
    await alexDevice.push(itemSetParent(cake, party, secondsAgo(20)));
    await samDevice.updates();

    const committed = await samDevice.push(itemSetParent(party, cake, secondsAgo(10)));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "An item can't go under itself, or under an item that's under it.",
    });
    expect((await itemAsCaughtUpBy(samDevice, party))?.parentId).toBe("");
  });

  it("puts any item under an event, which Google keeps as its own event or never sees", async () => {
    const { token } = await signIn(alex);
    const device = await connect(alex);
    await connectGoogle(token);
    await work();
    const personal = await spaceOwnedBy(device, SpaceKind.PERSONAL);
    const event = (title: string, hour: number) =>
      itemCreate({
        spaceId: personal,
        kind: ItemKind.EVENT,
        title,
        startsAt: timestampFromMs(Date.parse(`2026-11-20T${hour}:00:00Z`)),
        endsAt: timestampFromMs(Date.parse(`2026-11-20T${hour + 1}:00:00Z`)),
      });
    const concert = event("Concert", 19);
    const dinner = event("Dinner", 17);
    const tickets = itemCreate({ spaceId: personal, title: "Print the tickets" });

    const committed = await device.push(
      concert,
      dinner,
      tickets,
      itemSetParent(idOf(dinner), idOf(concert)),
      itemSetParent(idOf(tickets), idOf(concert)),
    );
    await work();

    expect(committed.results.map(resultOf)).toEqual(
      committed.results.map(() => ({ committed: true })),
    );
    const items = itemsIn(await rowsCaughtUpBy(device));
    expect(items.filter(({ parentId }) => parentId === idOf(concert)).map(({ id }) => id)).toEqual([
      idOf(dinner),
      idOf(tickets),
    ]);
    const inGoogle = [...fakeGoogle.calendars.keys()].flatMap((id) => fakeGoogle.eventsOf(id));
    expect(inGoogle.map(({ summary }) => summary).sort()).toEqual(["Concert", "Dinner"]);
  });

  it("refuses a parent that doesn't exist, or that the member doesn't see", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const alexInbox = await spaceOwnedBy(alexDevice, SpaceKind.INBOX);
    const samInbox = await spaceOwnedBy(samDevice, SpaceKind.INBOX);
    const private_ = await newTask(alexDevice, alexInbox);
    const cake = await newTask(samDevice, samInbox);

    const committed = await samDevice.push(
      itemSetParent(cake, private_),
      itemSetParent(cake, newId()),
    );

    const missing = { refused: "There's no such item to go under." };
    expect(committed.results.map(resultOf)).toEqual([missing, missing]);
  });

  it("moves an item put under a parent in another space there, with everything under it", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const personal = await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL);
    const party = await newTask(alexDevice, home);
    const food = await newTask(alexDevice, personal);
    const cake = await newTask(alexDevice, personal, food);
    await samDevice.updates();

    await alexDevice.push(itemSetParent(food, party));

    expect(itemsIn(await samDevice.updates())).toEqual([
      { id: food, spaceId: home, parentId: party },
      { id: cake, spaceId: home, parentId: food },
    ]);
  });

  it("has no effect on a parent in another space when the item moved later", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const personal = await spaceOwnedBy(device, SpaceKind.PERSONAL);
    const party = await newTask(device, personal);
    const cake = await newTask(device, inbox);
    await device.push(
      itemMove(cake, personal, secondsAgo(10)),
      itemMove(cake, inbox, secondsAgo(5)),
    );

    const committed = await device.push(itemSetParent(cake, party, secondsAgo(20)));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    expect(await itemAsCaughtUpBy(device, cake)).toEqual({
      id: cake,
      spaceId: inbox,
      parentId: "",
    });
  });
});

describe("moving an item with items under it", () => {
  it("moves everything under it, which members who can't see the new space drop", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const personal = await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL);
    const party = await newTask(alexDevice, home);
    const food = await newTask(alexDevice, home, party);
    const cake = await newTask(alexDevice, home, food);
    await samDevice.updates();

    await alexDevice.push(itemMove(party, personal));

    expect(deletedIn(await samDevice.updates(), RowKind.ITEM).sort()).toEqual(
      [party, food, cake].sort(),
    );
    expect(itemsIn(await rowsCaughtUpBy(samDevice))).toEqual([]);
    const rows = itemsIn(await rowsCaughtUpBy(alexDevice));
    expect(rows.filter(({ id }) => [party, food, cake].includes(id))).toEqual([
      { id: party, spaceId: personal, parentId: "" },
      { id: food, spaceId: personal, parentId: party },
      { id: cake, spaceId: personal, parentId: food },
    ]);
  });

  it("refuses moving an item that's under another, which moves with its parent", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const personal = await spaceOwnedBy(device, SpaceKind.PERSONAL);
    const party = await newTask(device, inbox);
    const cake = await newTask(device, inbox, party);

    const committed = await device.push(itemMove(cake, personal));
    const takenOut = await device.push(itemSetParent(cake, ""), itemMove(cake, personal));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "An item under another moves with it. Take it out first.",
    });
    expect(takenOut.results.map(resultOf)).toEqual([{ committed: true }, { committed: true }]);
  });

  it("moves many items under it with what's theirs, out of other members' sight and back", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const garden = await newSharedSpace(alexDevice);
    const personal = await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL);
    const party = await newNote(alexDevice, home);
    const carried = await putManyUnder(alexDevice, home, party);
    await samDevice.updates();
    const beforeGarden = await cursorOf(samDevice);

    await alexDevice.push(itemMove(party, garden, secondsAgo(20)));

    for (const device of [alexDevice, samDevice]) {
      const moved = itemsIn(await device.updates());
      expect(moved.map(({ id }) => id).sort()).toEqual(carried.get(RowKind.ITEM));
      expect(moved.every(({ spaceId }) => spaceId === garden)).toBe(true);
    }
    expect(carriedIn(await rowsCaughtUpBy(samDevice, beforeGarden))).toEqual(carried);
    const beforePersonal = await cursorOf(samDevice);

    await alexDevice.push(itemMove(party, personal, secondsAgo(10)));

    const kept = itemsIn(await alexDevice.updates());
    expect(kept.every(({ spaceId }) => spaceId === personal)).toBe(true);
    for (const rows of [
      await samDevice.updates(),
      await rowsCaughtUpBy(samDevice, beforePersonal),
    ]) {
      expect(carriedIn(rows)).toEqual(new Map());
      for (const [kind, ids] of carried) expect(deletedIn(rows, kind).sort()).toEqual(ids);
    }
    const beforeHome = await cursorOf(samDevice);

    await alexDevice.push(itemMove(party, home));

    expect(carriedIn(await samDevice.updates())).toEqual(carried);
    const caughtUp = await rowsCaughtUpBy(samDevice, beforeHome);
    expect(carriedIn(caughtUp)).toEqual(carried);
    expect(caughtUp.some(({ row }) => row.case === "deleted")).toBe(false);
  });
});

async function putManyUnder(device: Device, spaceId: string, parent: string) {
  const carried = new Map<RowKind, string[]>([[RowKind.ITEM, [parent]]]);
  const carry = (kind: RowKind, change: ChangeInit) => {
    carried.set(kind, [...(carried.get(kind) ?? []), idOf(change)].sort());
    return change;
  };
  await device.push(carry(RowKind.PAGE, bodyPage(parent)));
  let first = parent;
  for (let index = 0; index < 30; index++) {
    const task = carry(RowKind.ITEM, itemCreate({ spaceId }, secondsAgo(60)));
    const itemId = idOf(task);
    const under = index < 20 ? parent : first;
    const changes = [task, itemSetParent(itemId, under, secondsAgo(50))];
    if (under === parent) {
      const sticker = stickerPlace({ pageId: itemPageId(parent), itemId }, secondsAgo(50));
      changes.push(carry(RowKind.STICKER, sticker));
    }
    if (index === 0) first = itemId;
    if (index % 5 === 0)
      changes.push(carry(RowKind.COMPLETION, taskTick({ itemId }, secondsAgo(50))));
    if (index % 10 === 0)
      changes.push(carry(RowKind.LIST_LINE, listLineCreate({ spaceId, parentId: itemId })));
    const committed = await device.push(...changes);
    expect(committed.results.map(resultOf)).not.toContainEqual(
      expect.objectContaining({ refused: expect.anything() }),
    );
  }
  await device.updates();
  return carried;
}

const carriedKinds = {
  item: RowKind.ITEM,
  page: RowKind.PAGE,
  sticker: RowKind.STICKER,
  completion: RowKind.COMPLETION,
  textGroup: RowKind.TEXT_GROUP,
  textBlock: RowKind.TEXT_BLOCK,
  listLine: RowKind.LIST_LINE,
} as const;

function carriedIn(rows: Row[]): Map<RowKind, string[]> {
  const byKind = new Map<RowKind, string[]>();
  for (const { row } of rows) {
    if (!row.case || !(row.case in carriedKinds)) continue;
    const kind = carriedKinds[row.case as keyof typeof carriedKinds];
    const { id } = row.value as { id: string };
    byKind.set(kind, [...(byKind.get(kind) ?? []), id].sort());
  }
  return byKind;
}

describe("deleting an item with items under it", () => {
  it("moves the items still under it up to its own parent", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const party = await newTask(alexDevice, home);
    const food = await newTask(alexDevice, home, party);
    const cake = await newTask(alexDevice, home, food);
    await samDevice.updates();

    await alexDevice.push(itemDelete(food));

    const rows = await samDevice.updates();
    expect(deletedIn(rows, RowKind.ITEM)).toEqual([food]);
    expect(itemsIn(rows)).toEqual([{ id: cake, spaceId: home, parentId: party }]);
  });

  it("moves them to the top of its space when it was at the top", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newTask(device, inbox);
    const cake = await newTask(device, inbox, party);

    await device.push(itemDelete(party));

    expect(await itemAsCaughtUpBy(device, cake)).toEqual({
      id: cake,
      spaceId: inbox,
      parentId: "",
    });
  });

  it("gives every device a sticker for each, in their list's order, below the last on their parent note's first page", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const { memberId } = await signIn(alex);
    const home = await newSharedSpace(alexDevice);
    const party = await newNote(alexDevice, home);
    const drinks = await newTask(alexDevice, home, party);
    const food = await newTask(alexDevice, home, party);
    const cake = await newTask(alexDevice, home, food);
    const pie = await newTask(alexDevice, home, food);
    const partyPage = await bodyPageOf(alexDevice, party);
    await alexDevice.push(
      stickerPlace({ pageId: partyPage, itemId: drinks, y: spot(0) }),
      stickerPlace({ pageId: partyPage, itemId: food, y: spot(1) }),
      itemSetPosition(pie, "1"),
    );
    await alexDevice.updates();
    await samDevice.updates();

    await alexDevice.push(itemDelete(food));

    const placed = { pageId: partyPage, x: pageMargin, kind: StickerKind.TASK, placedBy: memberId };
    for (const device of [alexDevice, samDevice]) {
      expect(stickersIn(await device.updates())).toEqual([
        { ...placed, itemId: pie, y: spot(1) },
        { ...placed, itemId: cake, y: spot(2) },
      ]);
    }
  });

  it("places no sticker for them under a task or an event, which holds them in its document", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newTask(device, inbox);
    const food = await newTask(device, inbox, party);
    const cake = await newTask(device, inbox, food);

    await device.push(itemDelete(food));

    const rows = await device.updates();
    expect(pagesIn(rows)).toEqual([]);
    expect(stickersIn(rows)).toEqual([]);
    expect(await itemAsCaughtUpBy(device, cake)).toEqual({
      id: cake,
      spaceId: inbox,
      parentId: party,
    });
  });

  it("moves them to the end of their space's list, with no sticker, when they reach the top", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newTask(device, inbox);
    const cake = await newTask(device, inbox, party);
    const shopping = await newTask(device, inbox);

    await device.push(itemDelete(party));

    const rows = await device.updates();
    expect(pagesIn(rows)).toEqual([]);
    expect(stickersIn(rows)).toEqual([]);
    const items = (await rowsCaughtUpBy(device)).flatMap(({ row }) =>
      row.case === "item" ? [row.value] : [],
    );
    expect(items.sort(byPosition).map(({ id }) => id)).toEqual([shopping, cake]);
  });

  it("gives an event it moves up an event's sticker", async () => {
    const { memberId, token } = await signIn(alex);
    const device = await connect(alex);
    await connectGoogle(token);
    await work();
    const personal = await spaceOwnedBy(device, SpaceKind.PERSONAL);
    const party = await newNote(device, personal);
    const food = await newTask(device, personal, party);
    const dinner = itemCreate({
      spaceId: personal,
      kind: ItemKind.EVENT,
      startsAt: timestampFromMs(Date.parse("2026-11-20T19:00:00Z")),
      endsAt: timestampFromMs(Date.parse("2026-11-20T21:00:00Z")),
    });
    await device.push(dinner, itemSetParent(idOf(dinner), food));
    await device.updates();

    await device.push(itemDelete(food));

    const partyPage = itemPageId(party);
    const onPartyPage = stickersIn(await device.updates()).filter(
      ({ pageId }) => pageId === partyPage,
    );
    expect(onPartyPage).toEqual([
      {
        pageId: partyPage,
        itemId: idOf(dinner),
        x: pageMargin,
        y: spot(0),
        kind: StickerKind.EVENT,
        placedBy: memberId,
      },
    ]);
  });

  it("places their stickers below the head of a note's first page", async () => {
    const device = await connect(alex);
    const { memberId } = await signIn(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const ideas = itemCreate({ spaceId: inbox, kind: ItemKind.NOTE }, secondsAgo(60));
    await device.push(ideas);
    const food = await newTask(device, inbox, idOf(ideas));
    const cake = await newTask(device, inbox, food);

    await device.push(itemDelete(food));

    expect(stickersIn(await device.updates())).toEqual([
      {
        pageId: itemPageId(idOf(ideas)),
        itemId: cake,
        x: pageMargin,
        y: noteHeadRoom,
        kind: StickerKind.TASK,
        placedBy: memberId,
      },
    ]);
  });

  it("gives them stickers in the next free spot of their new parent note's first page", async () => {
    const device = await connect(alex);
    const { memberId } = await signIn(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newNote(device, inbox);
    const shopping = await newTask(device, inbox, party);
    const food = await newTask(device, inbox, party);
    const cake = await newTask(device, inbox, food);
    const partyPage = itemPageId(party);
    await device.push(
      bodyPage(party),
      stickerPlace({ pageId: partyPage, itemId: shopping, y: spot(0) }),
      stickerPlace({ pageId: partyPage, itemId: food, y: spot(1) }),
    );
    await device.updates();

    await device.push(itemDelete(food));

    expect(stickersIn(await device.updates())).toEqual([
      {
        pageId: partyPage,
        itemId: cake,
        x: pageMargin,
        y: spot(1),
        kind: StickerKind.TASK,
        placedBy: memberId,
      },
    ]);
  });

  it("steps their stickers aside at the foot of their new parent note's full first page", async () => {
    const device = await connect(alex);
    const { memberId } = await signIn(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newNote(device, inbox);
    const shopping = await newTask(device, inbox, party);
    const food = await newTask(device, inbox, party);
    const cake = await newTask(device, inbox, food);
    const pie = await newTask(device, inbox, food);
    const partyPage = itemPageId(party);
    const foot = a4Portrait.height - pageMargin - itemStickerSize.height;
    await device.push(
      bodyPage(party),
      stickerPlace({ pageId: partyPage, itemId: shopping, y: foot }),
      itemSetPosition(pie, "1"),
    );
    await device.updates();

    await device.push(itemDelete(food));

    const placed = { pageId: partyPage, y: foot, kind: StickerKind.TASK, placedBy: memberId };
    expect(stickersIn(await device.updates())).toEqual([
      { ...placed, itemId: pie, x: pageMargin + fullPageStep },
      { ...placed, itemId: cake, x: pageMargin + 2 * fullPageStep },
    ]);
  });

  it("keeps a sticker one already has on its new parent note's first page as its place, placing no other", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newNote(device, inbox);
    const food = await newTask(device, inbox, party);
    const cake = await newTask(device, inbox, food);
    const reference = stickerPlace({ pageId: await bodyPageOf(device, party), itemId: cake });
    await device.push(reference);
    await device.updates();

    await device.push(itemDelete(food));

    expect(stickersIn(await device.updates())).toEqual([]);
    const cakeStickers = (await rowsCaughtUpBy(device)).flatMap(({ row }) =>
      row.case === "sticker" && row.value.itemId === cake ? [row.value.id] : [],
    );
    expect(cakeStickers).toEqual([idOf(reference)]);
    expect((await device.push(stickerRemove(idOf(reference)))).results.map(resultOf)).toEqual([
      {
        refused:
          "A task's sticker stays on its parent note's first page until the task is deleted or moved.",
      },
    ]);
  });
  it("keeps only the earlier of two stickers one already has on its new parent note's first page", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const party = await newNote(alexDevice, home);
    const food = await newTask(alexDevice, home, party);
    const cake = await newTask(alexDevice, home, food);
    const partyPage = await bodyPageOf(alexDevice, party);
    const earlier = stickerPlace({ pageId: partyPage, itemId: cake }, secondsAgo(30));
    const later = stickerPlace({ pageId: partyPage, itemId: cake }, secondsAgo(20));
    await alexDevice.push(later, earlier);
    await Promise.all([alexDevice.updates(), samDevice.updates()]);

    await alexDevice.push(itemDelete(food));

    for (const device of [alexDevice, samDevice]) {
      expect(deletedIn(await device.updates(), RowKind.STICKER)).toEqual([idOf(later)]);
      expect(await stickersOfCaughtUpBy(device, cake)).toEqual([idOf(earlier)]);
    }
  });
});

describe("deleting an item with everything under it", () => {
  it("deletes them in one action, each as its own change, for every device that sees them", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const party = await newNote(alexDevice, home);
    const carried = await putManyUnder(alexDevice, home, party);
    await samDevice.updates();
    const before = await cursorOf(samDevice);

    const deletions = (await deepestFirst(alexDevice, party)).map((id) => itemDelete(id));
    const committed = await alexDevice.push(...together(deletions));

    const seqs = seqsOf(committed.results);
    expect(seqs).toEqual(oneAfterAnother(seqs));
    for (const rows of [
      await alexDevice.updates(),
      await samDevice.updates(),
      await rowsCaughtUpBy(samDevice, before),
    ]) {
      expect(carriedIn(rows)).toEqual(new Map());
      for (const [kind, ids] of carried) expect(deletedIn(rows, kind).sort()).toEqual(ids);
    }
    const afterFirst = await rowsCaughtUpBy(samDevice, seqs[0] ?? 0);
    expect(deletedIn(afterFirst, RowKind.ITEM)).not.toContain(idOf(deletions[0] ?? itemDelete("")));
    expect(deletedIn(afterFirst, RowKind.ITEM)).toHaveLength(deletions.length - 1);
  });

  it("sends a personal task's deletions only to its owner's devices", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const personal = await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL);
    const party = await newTask(alexDevice, personal);
    const food = await newTask(alexDevice, personal, party);
    await samDevice.updates();

    await alexDevice.push(...together([itemDelete(food), itemDelete(party)]));

    expect(deletedIn(await alexDevice.updates(), RowKind.ITEM)).toEqual([food, party]);
    expect(await samDevice.updates()).toEqual([]);
    expect(deletedIn(await rowsCaughtUpBy(samDevice), RowKind.ITEM)).toEqual([]);
  });

  it("moves up what's under an item the action deletes before it", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newTask(device, inbox);
    const food = await newTask(device, inbox, party);
    const cake = await newTask(device, inbox, food);

    const committed = await device.push(...together([itemDelete(party), itemDelete(food)]));

    expect(committed.results.map(resultOf)).toEqual([{ committed: true }, { committed: true }]);
    expect(itemsIn(await rowsCaughtUpBy(device))).toEqual([
      { id: cake, spaceId: inbox, parentId: "" },
    ]);
  });

  it("refuses the whole action, deleting nothing, when one deletion would be refused", async () => {
    const device = await connect(alex);
    const home = await newSharedSpace(device);
    const party = await newTask(device, home);
    const food = await newTask(device, home, party);
    const archived = await newSharedSpace(device);
    const bins = await newTask(device, archived);
    const binBags = await newTask(device, archived, bins);
    await device.push(spaceSetArchived(archived, true));
    await device.updates();

    const missing = await device.push(
      ...together([itemDelete(food), itemDelete(party), itemDelete(newId())]),
    );
    const inArchive = await device.push(...together([itemDelete(binBags), itemDelete(bins)]));

    const noSuchItem = { refused: "There's no such item." };
    expect(missing.results.map(resultOf)).toEqual([noSuchItem, noSuchItem, noSuchItem]);
    const isArchived = { refused: "This space is archived. Restore it to change it." };
    expect(inArchive.results.map(resultOf)).toEqual([isArchived, isArchived]);
    expect(await device.updates()).toEqual([]);
    expect(
      itemsIn(await rowsCaughtUpBy(device))
        .map(({ id }) => id)
        .sort(),
    ).toEqual([party, food, bins, binBags].sort());
  });
});

async function deepestFirst(device: Device, root: string): Promise<string[]> {
  const items = itemsIn(await rowsCaughtUpBy(device));
  const depthOf = (id: string): number => {
    const parentId = items.find((item) => item.id === id)?.parentId ?? "";
    return parentId === "" ? 0 : 1 + depthOf(parentId);
  };
  const isUnder = (id: string): boolean => {
    const parentId = items.find((item) => item.id === id)?.parentId ?? "";
    return parentId === root || (parentId !== "" && isUnder(parentId));
  };
  const under = items.map(({ id }) => id).filter(isUnder);
  return [...under.sort((a, b) => depthOf(b) - depthOf(a)), root];
}

function seqsOf(results: ChangeResult[]) {
  return results.map(({ result }) => (result.case === "seq" ? Number(result.value) : null));
}

function oneAfterAnother(seqs: (number | null)[]) {
  const first = seqs[0] ?? 0;
  return seqs.map((_, index) => first + index);
}

describe("stickers of items under another", () => {
  it("go on their parent note's first page, and on another note's as a reference", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newNote(device, inbox);
    const shopping = await newNote(device, inbox);
    const cake = await newTask(device, inbox, party);

    const committed = await device.push(
      stickerPlace({ pageId: await bodyPageOf(device, party), itemId: cake }),
      stickerPlace({ pageId: await bodyPageOf(device, shopping), itemId: cake }),
    );

    expect(committed.results.map(resultOf)).toEqual([{ committed: true }, { committed: true }]);
  });

  it("leave a page once the item no longer belongs there, and stay while it does", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newNote(device, inbox);
    const cake = await newTask(device, inbox);
    const onBody = stickerPlace({ pageId: await bodyPageOf(device, party), itemId: cake });

    const putUnder = await device.push(
      itemSetParent(cake, party),
      onBody,
      stickerRemove(idOf(onBody)),
    );
    const takenOut = await device.push(itemSetParent(cake, ""), stickerRemove(idOf(onBody)));

    expect(putUnder.results.map(resultOf)).toEqual([
      { committed: true },
      { committed: true },
      {
        refused:
          "A task's sticker stays on its parent note's first page until the task is deleted or moved.",
      },
    ]);
    expect(takenOut.results.map(resultOf)).toEqual([{ committed: true }, { committed: true }]);
  });

  it("keep only the earlier of two that devices out of touch place, one sticking the item on the note and one putting it under", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const party = await newNote(alexDevice, home);
    const cake = await newTask(alexDevice, home);
    const partyPage = await bodyPageOf(alexDevice, party);
    await Promise.all([alexDevice.updates(), samDevice.updates()]);
    const reference = stickerPlace({ pageId: partyPage, itemId: cake }, secondsAgo(30));
    const place = stickerPlace({ pageId: partyPage, itemId: cake }, secondsAgo(20));
    await alexDevice.push(reference);

    const committed = await samDevice.push(
      ...together([itemSetParent(cake, party, secondsAgo(20)), place]),
    );

    expect(committed.results.map(resultOf)).toEqual([{ committed: true }, { committed: true }]);
    for (const device of [alexDevice, samDevice]) {
      expect(deletedIn(await device.updates(), RowKind.STICKER)).toEqual([idOf(place)]);
      expect(await stickersOfCaughtUpBy(device, cake)).toEqual([idOf(reference)]);
    }
    expect((await samDevice.push(stickerRemove(idOf(reference)))).results.map(resultOf)).toEqual([
      {
        refused:
          "A task's sticker stays on its parent note's first page until the task is deleted or moved.",
      },
    ]);
  });

  it("keep the earlier of two that devices out of touch place, whichever arrives first", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const party = await newNote(alexDevice, home);
    const cake = await newTask(alexDevice, home);
    const partyPage = await bodyPageOf(alexDevice, party);
    await Promise.all([alexDevice.updates(), samDevice.updates()]);
    const reference = stickerPlace({ pageId: partyPage, itemId: cake }, secondsAgo(30));
    const place = stickerPlace({ pageId: partyPage, itemId: cake }, secondsAgo(20));
    await samDevice.push(...together([itemSetParent(cake, party, secondsAgo(20)), place]));
    await Promise.all([alexDevice.updates(), samDevice.updates()]);

    const committed = await alexDevice.push(reference);

    expect(committed.results.map(resultOf)).toEqual([{ committed: true }]);
    for (const device of [alexDevice, samDevice]) {
      expect(deletedIn(await device.updates(), RowKind.STICKER)).toEqual([idOf(place)]);
      expect(await stickersOfCaughtUpBy(device, cake)).toEqual([idOf(reference)]);
    }
  });

  it("keep only the earlier of two that devices out of touch place, each putting the item under the same note", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const party = await newNote(alexDevice, home);
    const cake = await newTask(alexDevice, home);
    const partyPage = await bodyPageOf(alexDevice, party);
    await Promise.all([alexDevice.updates(), samDevice.updates()]);
    const alexPlace = stickerPlace({ pageId: partyPage, itemId: cake }, secondsAgo(30));
    const samPlace = stickerPlace({ pageId: partyPage, itemId: cake, y: 100 }, secondsAgo(20));
    await alexDevice.push(...together([itemSetParent(cake, party, secondsAgo(30)), alexPlace]));

    await samDevice.push(...together([itemSetParent(cake, party, secondsAgo(20)), samPlace]));

    for (const device of [alexDevice, samDevice]) {
      expect(deletedIn(await device.updates(), RowKind.STICKER)).toEqual([idOf(samPlace)]);
      expect(await stickersOfCaughtUpBy(device, cake)).toEqual([idOf(alexPlace)]);
    }
  });

  it("keep the one with the smaller id of two placed at the same time", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newNote(device, inbox);
    const cake = await newTask(device, inbox, party);
    const partyPage = await bodyPageOf(device, party);
    const [first, second] = [newId(), newId()].sort();
    const at = secondsAgo(20);

    await device.push(
      stickerPlace({ pageId: partyPage, itemId: cake, stickerId: second }, at),
      stickerPlace({ pageId: partyPage, itemId: cake, stickerId: first }, at),
    );

    expect(await stickersOfCaughtUpBy(device, cake)).toEqual([first]);
  });

  it("keep every reference to an item on a note it isn't under", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const party = await newNote(device, inbox);
    const shopping = await newNote(device, inbox);
    const cake = await newTask(device, inbox, party);
    const shoppingPage = await bodyPageOf(device, shopping);
    const references = [
      stickerPlace({ pageId: shoppingPage, itemId: cake }, secondsAgo(30)),
      stickerPlace({ pageId: shoppingPage, itemId: cake }, secondsAgo(20)),
    ];

    await device.push(...references);

    expect(deletedIn(await device.updates(), RowKind.STICKER)).toEqual([]);
    expect(await stickersOfCaughtUpBy(device, cake)).toEqual(references.map(idOf));
  });

  it("keep only the earlier of an item's references on a note's first page once it's put under the note", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const party = await newNote(alexDevice, home);
    const cake = await newTask(alexDevice, home);
    const partyPage = await bodyPageOf(alexDevice, party);
    const earlier = stickerPlace({ pageId: partyPage, itemId: cake }, secondsAgo(30));
    const later = stickerPlace({ pageId: partyPage, itemId: cake }, secondsAgo(20));
    await alexDevice.push(earlier);
    await samDevice.push(later);
    await Promise.all([alexDevice.updates(), samDevice.updates()]);

    await samDevice.push(itemSetParent(cake, party));

    for (const device of [alexDevice, samDevice]) {
      expect(deletedIn(await device.updates(), RowKind.STICKER)).toEqual([idOf(later)]);
      expect(await stickersOfCaughtUpBy(device, cake)).toEqual([idOf(earlier)]);
    }
  });
});
