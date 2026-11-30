import { reset } from "cloudflare:test";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  a2Landscape,
  a4Portrait,
  calendarPageId,
  calendarPageKinds,
  itemPageId,
  spacePageId,
  spotInDay,
} from "@foyer/shared";
import { type Item, ItemKind, RepeatFrom } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type Sticker, StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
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
  itemSetKind,
  itemSetParent,
  itemSetRepeat,
  itemSetTime,
  pageCreate,
  signIn,
  spaceCreate,
  spaceSetArchived,
  stickerPlace,
  stickerRemove,
  taskTick,
} from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";
const pageKinds = { month: PageKind.MONTH, week: PageKind.WEEK, day: PageKind.DAY };

const devices: Device[] = [];

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  fakeGoogle.reset();
  await reset();
});

async function connect(email: string, google = false): Promise<Device> {
  const { token } = await signIn(email);
  const device = await Device.connect(token);
  devices.push(device);
  await device.welcome();
  if (google) {
    await connectGoogle(token, { timeZone: "Europe/Madrid" });
    await work();
  }
  return device;
}

type Known = {
  items: Map<string, Item>;
  stickers: Map<string, Sticker>;
  completions: Set<string>;
  spaces: Map<string, { kind: SpaceKind; name: string }>;
};

async function knownBy(device: Device): Promise<Known> {
  const rows: Row[] = (await device.catchUp()).flatMap(({ rows }) => rows);
  const known: Known = {
    items: new Map(),
    stickers: new Map(),
    completions: new Set(),
    spaces: new Map(),
  };
  for (const { row } of rows) {
    if (row.case === "item") known.items.set(row.value.id, row.value);
    if (row.case === "sticker") known.stickers.set(row.value.id, row.value);
    if (row.case === "completion") known.completions.add(row.value.itemId);
    if (row.case === "space") known.spaces.set(row.value.id, row.value);
    if (row.case === "deleted" && row.value.kind === RowKind.STICKER) {
      known.stickers.delete(row.value.id);
    }
  }
  return known;
}

async function spaceOf(device: Device, kind: SpaceKind): Promise<string> {
  const { spaces } = await knownBy(device);
  return [...spaces].find(([, space]) => space.kind === kind)?.[0] ?? "";
}

async function newSharedSpace(device: Device, name = "Home"): Promise<string> {
  const create = spaceCreate({ name, kind: SpaceKind.SHARED });
  await device.push(create);
  await device.updates();
  return idOf(create);
}

function resultsOf(results: ChangeResult[]) {
  return results.map((result) =>
    result.result.case === "refused"
      ? { refused: result.result.value.reason }
      : { committed: result.result.case === "seq" },
  );
}

async function newTask(device: Device, spaceId: string, options: { date?: string } = {}) {
  const { date = "" } = options;
  const task = itemCreate({ spaceId, title: "Dentist", description: "Bring the card", date });
  const itemId = idOf(task);
  const pageId = spacePageId(spaceId, 1);
  const { stickers } = await knownBy(device);
  const pageMade = [...stickers.values()].some((sticker) => sticker.pageId === pageId);
  const onSpace = stickerPlace({ pageId, itemId });
  const changes = [
    ...(pageMade
      ? []
      : [pageCreate({ pageId, kind: PageKind.SPACE, spaceId, number: 1, ...a4Portrait })]),
    task,
    onSpace,
    ...(date === "" ? [] : calendarStickers(itemId, date)),
  ];
  expect(resultsOf((await device.push(...changes)).results)).toEqual(
    changes.map(() => ({ committed: true })),
  );
  await device.updates();
  return { itemId, spaceStickerId: idOf(onSpace) };
}

function calendarStickers(itemId: string, date: string): ChangeInit[] {
  return calendarPageKinds.flatMap((kind) => {
    const pageId = calendarPageId(kind, date);
    const size = kind === "day" ? a4Portrait : a2Landscape;
    return [
      pageCreate({ pageId, kind: pageKinds[kind], ...size }),
      stickerPlace({
        pageId,
        itemId,
        occurrence: date,
        ...spotInDay(pageId, size, date, []),
      }),
    ];
  });
}

async function stickersOf(device: Device, itemId: string): Promise<Sticker[]> {
  const { stickers } = await knownBy(device);
  return [...stickers.values()].filter((sticker) => sticker.itemId === itemId);
}

const evening = {
  startsAt: timestampFromMs(Date.parse("2026-11-20T23:30:00Z")),
  endsAt: timestampFromMs(Date.parse("2026-11-21T00:30:00Z")),
};

describe("turning a task into a note", () => {
  it("keeps what they share, clears its date, time and repeat rule, and turns its stickers", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const { itemId, spaceStickerId } = await newTask(alexDevice, home, { date: "2026-11-17" });
    const other = await newTask(alexDevice, home);
    const reference = stickerPlace({ pageId: itemPageId(other.itemId), itemId });
    await alexDevice.push(
      itemSetTime(itemId, "19:00"),
      itemSetRepeat(itemId, "FREQ=WEEKLY", RepeatFrom.SCHEDULE),
      taskTick({ itemId, occurrence: "2026-11-17", nextDate: "2026-11-24" }),
      pageCreate({
        pageId: itemPageId(other.itemId),
        kind: PageKind.ITEM,
        itemId: other.itemId,
        ...a4Portrait,
      }),
      reference,
    );
    await alexDevice.updates();
    await samDevice.updates();

    const turned = await alexDevice.push(
      itemSetKind(itemId, ItemKind.NOTE),
      stickerRemove(spaceStickerId),
    );

    expect(resultsOf(turned.results)).toEqual([{ committed: true }, { committed: true }]);
    for (const device of [alexDevice, samDevice]) {
      const known = await knownBy(device);
      expect(known.items.get(itemId)).toMatchObject({
        kind: ItemKind.NOTE,
        title: "Dentist",
        description: "Bring the card",
        date: "",
        time: "",
        repeat: "",
        repeatFrom: RepeatFrom.UNSPECIFIED,
      });
      const left = [...known.stickers.values()].filter((sticker) => sticker.itemId === itemId);
      expect(left.map(({ id, kind }) => ({ id, kind }))).toEqual([
        { id: idOf(reference), kind: StickerKind.NOTE },
      ]);
      expect(known.completions.has(itemId)).toBe(true);
    }
  });

  it("turns an Inbox task, keeping the items under it", async () => {
    const device = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const { itemId, spaceStickerId } = await newTask(device, inbox);
    const child = itemCreate({ spaceId: inbox, title: "Find the card" });
    await device.push(child, itemSetParent(idOf(child), itemId));
    await device.updates();

    const turned = await device.push(
      itemSetKind(itemId, ItemKind.NOTE),
      stickerRemove(spaceStickerId),
    );

    expect(resultsOf(turned.results)).toEqual([{ committed: true }, { committed: true }]);
    const { items } = await knownBy(device);
    expect(items.get(itemId)).toMatchObject({ kind: ItemKind.NOTE, spaceId: inbox });
    expect(items.get(idOf(child))).toMatchObject({ kind: ItemKind.TASK, parentId: itemId });
  });
});

describe("turning a task into an event", () => {
  it("writes it to its space's calendar, dated by when it starts there", async () => {
    const device = await connect(alex, true);
    const personal = await spaceOf(device, SpaceKind.PERSONAL);
    const { itemId, spaceStickerId } = await newTask(device, personal, { date: "2026-11-20" });
    await device.push(itemSetTime(itemId, "19:00"));
    await device.updates();

    const turned = await device.push(
      itemSetKind(itemId, ItemKind.EVENT, evening),
      stickerRemove(spaceStickerId),
    );
    await work();

    expect(resultsOf(turned.results)).toEqual([{ committed: true }, { committed: true }]);
    const { items } = await knownBy(device);
    expect(items.get(itemId)).toMatchObject({
      kind: ItemKind.EVENT,
      title: "Dentist",
      date: "2026-11-21",
      time: "",
      startsAt: evening.startsAt,
      endsAt: evening.endsAt,
    });
    const stickers = await stickersOf(device, itemId);
    expect(stickers.map(({ kind, pageId, occurrence }) => ({ kind, pageId, occurrence }))).toEqual(
      expect.arrayContaining(
        calendarPageKinds.map((kind) => ({
          kind: StickerKind.EVENT,
          pageId: calendarPageId(kind, "2026-11-21"),
          occurrence: "2026-11-21",
        })),
      ),
    );
    expect(stickers).toHaveLength(calendarPageKinds.length);
    const [calendar] = [...fakeGoogle.calendars.keys()];
    expect(fakeGoogle.eventsOf(calendar ?? "")).toEqual([
      expect.objectContaining({
        summary: "Dentist",
        description: "Bring the card",
        start: { dateTime: "2026-11-20T23:30:00.000Z" },
        end: { dateTime: "2026-11-21T00:30:00.000Z" },
      }),
    ]);
  });

  it("turns a repeating task into one event, on its next date", async () => {
    const device = await connect(alex, true);
    const personal = await spaceOf(device, SpaceKind.PERSONAL);
    const { itemId, spaceStickerId } = await newTask(device, personal, { date: "2026-11-20" });
    await device.push(itemSetRepeat(itemId, "FREQ=WEEKLY", RepeatFrom.SCHEDULE));
    await device.updates();

    const allDay = { startsOn: "2026-11-20", endsOn: "2026-11-20" };
    await device.push(itemSetKind(itemId, ItemKind.EVENT, allDay), stickerRemove(spaceStickerId));
    await work();

    const { items } = await knownBy(device);
    expect(items.get(itemId)).toMatchObject({
      kind: ItemKind.EVENT,
      date: "2026-11-20",
      repeat: "",
      startsOn: "2026-11-20",
    });
    const [calendar] = [...fakeGoogle.calendars.keys()];
    const inGoogle = fakeGoogle.eventsOf(calendar ?? "");
    expect(inGoogle).toEqual([expect.objectContaining({ start: { date: "2026-11-20" } })]);
    expect(inGoogle[0]?.recurrence).toBeUndefined();
  });

  it("goes with a move to a space that has a calendar, and the items under it moving up, in one push", async () => {
    const device = await connect(alex, true);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const personal = await spaceOf(device, SpaceKind.PERSONAL);
    const { itemId, spaceStickerId } = await newTask(device, inbox);
    const child = itemCreate({ spaceId: inbox, title: "Find the card" });
    await device.push(child, itemSetParent(idOf(child), itemId));
    await device.updates();

    const turned = await device.push(
      itemSetParent(idOf(child), ""),
      itemMove(itemId, personal),
      stickerRemove(spaceStickerId),
      itemSetKind(itemId, ItemKind.EVENT, evening),
    );

    expect(resultsOf(turned.results)).toEqual(turned.results.map(() => ({ committed: true })));
    const { items } = await knownBy(device);
    expect(items.get(itemId)).toMatchObject({ kind: ItemKind.EVENT, spaceId: personal });
    expect(items.get(idOf(child))).toMatchObject({ spaceId: inbox, parentId: "" });
  });
});

describe("turning a deleted task", () => {
  it("has no effect, and sends the device the task as it is", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const { itemId } = await newTask(alexDevice, home);
    await samDevice.updates();
    await alexDevice.push(itemDelete(itemId));

    const turned = await samDevice.push(itemSetKind(itemId, ItemKind.NOTE));

    expect(resultsOf(turned.results)).toEqual([{ committed: true }]);
    const { items } = await knownBy(samDevice);
    expect(items.has(itemId)).toBe(false);
  });
});

describe("refusing to turn an item", () => {
  it("refuses any item but a task, so the first of two turns of a task wins", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const { itemId } = await newTask(alexDevice, home);
    await samDevice.updates();

    await alexDevice.push(itemSetKind(itemId, ItemKind.NOTE));
    const second = await samDevice.push(itemSetKind(itemId, ItemKind.NOTE));

    expect(resultsOf(second.results)).toEqual([
      { refused: "Only a task can be turned into another kind." },
    ]);
  });

  it("refuses turning a task into a task, or into no kind", async () => {
    const device = await connect(alex);
    const { itemId } = await newTask(device, await spaceOf(device, SpaceKind.PERSONAL));

    for (const kind of [ItemKind.TASK, ItemKind.UNSPECIFIED]) {
      const refused = await device.push(itemSetKind(itemId, kind));
      expect(resultsOf(refused.results)).toEqual([
        { refused: "A task can only be turned into a note or an event." },
      ]);
    }
  });

  it("refuses an event without exactly one pair of times, and a note with a time", async () => {
    const device = await connect(alex, true);
    const { itemId } = await newTask(device, await spaceOf(device, SpaceKind.PERSONAL));
    const allDay = { startsOn: "2026-11-20", endsOn: "2026-11-20" };

    const results = [
      await device.push(itemSetKind(itemId, ItemKind.EVENT)),
      await device.push(itemSetKind(itemId, ItemKind.EVENT, { ...allDay, ...evening })),
      await device.push(itemSetKind(itemId, ItemKind.NOTE, allDay)),
    ].flatMap(({ results }) => resultsOf(results));

    expect(results).toEqual([
      { refused: expect.any(String) },
      { refused: expect.any(String) },
      { refused: "Only events have a time." },
    ]);
    expect((await knownBy(device)).items.get(itemId)?.kind).toBe(ItemKind.TASK);
  });

  it("refuses an event in a space without a Google calendar", async () => {
    const device = await connect(alex);
    const { itemId } = await newTask(device, await spaceOf(device, SpaceKind.INBOX));

    const refused = await device.push(itemSetKind(itemId, ItemKind.EVENT, evening));

    expect(resultsOf(refused.results)).toEqual([
      { refused: "An event can only go in a space with a Google calendar." },
    ]);
  });

  it("refuses an event that would hold items", async () => {
    const device = await connect(alex, true);
    const personal = await spaceOf(device, SpaceKind.PERSONAL);
    const { itemId } = await newTask(device, personal);
    const child = itemCreate({ spaceId: personal, title: "Find the card" });
    await device.push(child, itemSetParent(idOf(child), itemId));
    await device.updates();

    const refused = await device.push(itemSetKind(itemId, ItemKind.EVENT, evening));

    expect(resultsOf(refused.results)).toEqual([
      { refused: "An event can't hold items. Move the items under the task first." },
    ]);
  });

  it("refuses a task in an archived space", async () => {
    const device = await connect(alex);
    const home = await newSharedSpace(device);
    const { itemId } = await newTask(device, home);
    await device.push(spaceSetArchived(home, true));
    await device.updates();

    const refused = await device.push(itemSetKind(itemId, ItemKind.NOTE));

    expect(resultsOf(refused.results)).toEqual([
      { refused: "This space is archived. Restore it to change it." },
    ]);
  });

  it("refuses a task the member doesn't see", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const { itemId } = await newTask(alexDevice, await spaceOf(alexDevice, SpaceKind.PERSONAL));

    const refused = await samDevice.push(itemSetKind(itemId, ItemKind.NOTE));

    expect(resultsOf(refused.results)).toEqual([{ refused: "There's no such item." }]);
  });
});
