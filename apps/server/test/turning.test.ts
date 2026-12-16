import { reset } from "cloudflare:test";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { a4Portrait, itemPageId } from "@foyer/shared";
import { type Item, ItemKind, RepeatFrom } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { ListLine } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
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
  listLineChange,
  listLineCreate,
  pageCreate,
  signIn,
  spaceCreate,
  spaceSetArchived,
  stickerPlace,
  taskTick,
  together,
} from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";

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
  lines: Map<string, ListLine>;
  stickers: Map<string, Sticker>;
  completions: Set<string>;
  spaces: Map<string, { kind: SpaceKind; name: string }>;
};

async function knownBy(device: Device): Promise<Known> {
  const rows: Row[] = (await device.catchUp()).flatMap(({ rows }) => rows);
  const known: Known = {
    items: new Map(),
    lines: new Map(),
    stickers: new Map(),
    completions: new Set(),
    spaces: new Map(),
  };
  for (const { row } of rows) {
    if (row.case === "item") known.items.set(row.value.id, row.value);
    if (row.case === "listLine") known.lines.set(row.value.id, row.value);
    if (row.case === "deleted" && row.value.kind === RowKind.LIST_LINE) {
      known.lines.delete(row.value.id);
    }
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
  expect(resultsOf((await device.push(task)).results)).toEqual([{ committed: true }]);
  await device.updates();
  return { itemId: idOf(task) };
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
    const { itemId } = await newTask(alexDevice, home, { date: "2026-11-17" });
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

    const turned = await alexDevice.push(itemSetKind(itemId, ItemKind.NOTE));

    expect(resultsOf(turned.results)).toEqual([{ committed: true }]);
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
    const { itemId } = await newTask(device, inbox);
    const child = itemCreate({ spaceId: inbox, title: "Find the card" });
    await device.push(child, itemSetParent(idOf(child), itemId));
    await device.updates();

    const turned = await device.push(itemSetKind(itemId, ItemKind.NOTE));

    expect(resultsOf(turned.results)).toEqual([{ committed: true }]);
    const { items } = await knownBy(device);
    expect(items.get(itemId)).toMatchObject({ kind: ItemKind.NOTE, spaceId: inbox });
    expect(items.get(idOf(child))).toMatchObject({ kind: ItemKind.TASK, parentId: itemId });
  });
});

describe("turning a task into an event", () => {
  it("writes it to its space's calendar, dated by when it starts there", async () => {
    const device = await connect(alex, true);
    const personal = await spaceOf(device, SpaceKind.PERSONAL);
    const { itemId } = await newTask(device, personal, { date: "2026-11-20" });
    await device.push(itemSetTime(itemId, "19:00"));
    await device.updates();

    const turned = await device.push(itemSetKind(itemId, ItemKind.EVENT, evening));
    await work();

    expect(resultsOf(turned.results)).toEqual([{ committed: true }]);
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
    expect(stickers.map(({ kind, pageId, occurrence }) => ({ kind, pageId, occurrence }))).toEqual([
      { kind: StickerKind.EVENT, pageId: "day:2026-11-21", occurrence: "2026-11-21" },
    ]);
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
    const { itemId } = await newTask(device, personal, { date: "2026-11-20" });
    await device.push(itemSetRepeat(itemId, "FREQ=WEEKLY", RepeatFrom.SCHEDULE));
    await device.updates();

    const allDay = { startsOn: "2026-11-20", endsOn: "2026-11-20" };
    await device.push(itemSetKind(itemId, ItemKind.EVENT, allDay));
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

  it("goes with a move to a space that has a calendar, keeping what's under it out of Google", async () => {
    const device = await connect(alex, true);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const personal = await spaceOf(device, SpaceKind.PERSONAL);
    const { itemId } = await newTask(device, inbox);
    const child = itemCreate({ spaceId: inbox, title: "Find the card" });
    const line = listLineCreate({ spaceId: inbox, parentId: itemId, markdown: "Ask at the desk" });
    await device.push(child, itemSetParent(idOf(child), itemId), line);
    await device.updates();

    const turned = await device.push(
      itemMove(itemId, personal),
      itemSetKind(itemId, ItemKind.EVENT, evening),
    );
    await work();

    expect(resultsOf(turned.results)).toEqual([{ committed: true }, { committed: true }]);
    const { items, lines } = await knownBy(device);
    expect(items.get(itemId)).toMatchObject({ kind: ItemKind.EVENT, spaceId: personal });
    expect(items.get(idOf(child))).toMatchObject({ spaceId: personal, parentId: itemId });
    expect(lines.get(idOf(line))).toMatchObject({ spaceId: personal, parentId: itemId });
    const [calendar] = [...fakeGoogle.calendars.keys()];
    expect(fakeGoogle.eventsOf(calendar ?? "")).toEqual([
      expect.objectContaining({ summary: "Dentist", description: "Bring the card" }),
    ]);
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

  it("refuses a note while lines are under the task, so a line added meanwhile is kept", async () => {
    const device = await connect(alex);
    const personal = await spaceOf(device, SpaceKind.PERSONAL);
    const { itemId } = await newTask(device, personal);
    const first = listLineCreate({
      spaceId: personal,
      parentId: itemId,
      markdown: "Ask at the desk",
    });
    const meanwhile = listLineCreate({ spaceId: personal, parentId: itemId, position: "W" });
    await device.push(first, meanwhile);
    await device.updates();
    const lineDelete = (line: ChangeInit) =>
      listLineChange({ case: "listLineDelete", value: { lineId: idOf(line) } });

    const refused = await device.push(
      ...together([lineDelete(first), itemSetKind(itemId, ItemKind.NOTE)]),
    );
    const turned = await device.push(
      ...together([lineDelete(first), lineDelete(meanwhile), itemSetKind(itemId, ItemKind.NOTE)]),
    );

    expect(resultsOf(refused.results)).toEqual([
      { refused: "A task's lines must be put on its page before it becomes a note." },
      { refused: "A task's lines must be put on its page before it becomes a note." },
    ]);
    expect(resultsOf(turned.results)).toEqual(turned.results.map(() => ({ committed: true })));
    const { items, lines } = await knownBy(device);
    expect(items.get(itemId)).toMatchObject({ kind: ItemKind.NOTE });
    expect(lines.size).toBe(0);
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
