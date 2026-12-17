import { reset, runInDurableObject } from "cloudflare:test";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { a4Portrait, byPosition, itemPageId, newId } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { ListLine } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ChangeResult, type Row, RowKind } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import { theHousehold } from "../src/household";
import { moveDescriptionsIntoDocuments } from "../src/lists";
import { householdMigrations, runJobs } from "../src/migrations";
import { connectGoogle, work } from "./calendar-helpers";
import {
  type ChangeInit,
  Device,
  idOf,
  itemCreate,
  itemDelete,
  itemMove,
  itemSetDate,
  itemSetParent,
  listLineChange,
  listLineCreate,
  madeAt,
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

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  fakeGoogle.reset();
  await reset();
});

function resultsOf(results: ChangeResult[]) {
  return results.map((result) =>
    result.result.case === "refused"
      ? { refused: result.result.value.reason }
      : { committed: result.result.case === "seq" },
  );
}

async function pushed(device: Device, ...changes: ChangeInit[]) {
  const { results } = await device.push(...changes);
  await device.updates();
  return resultsOf(results);
}

function linesIn(rows: Row[]): ListLine[] {
  return rows.flatMap(({ row }) => (row.case === "listLine" ? [row.value] : []));
}

function itemsIn(rows: Row[]): Item[] {
  return rows.flatMap(({ row }) => (row.case === "item" ? [row.value] : []));
}

function deletedIn(rows: Row[], kind: RowKind): string[] {
  return rows
    .flatMap(({ row }) => (row.case === "deleted" && row.value.kind === kind ? [row.value.id] : []))
    .sort();
}

async function caughtUp(device: Device, cursor = 0): Promise<Row[]> {
  return (await device.catchUp(cursor)).flatMap(({ rows }) => rows);
}

async function heldBy(device: Device) {
  const lines = new Map<string, ListLine>();
  const items = new Map<string, Item>();
  for (const { row } of await caughtUp(device)) {
    if (row.case === "listLine") lines.set(row.value.id, row.value);
    if (row.case === "item") items.set(row.value.id, row.value);
    if (row.case === "deleted" && row.value.kind === RowKind.LIST_LINE) lines.delete(row.value.id);
    if (row.case === "deleted" && row.value.kind === RowKind.ITEM) items.delete(row.value.id);
  }
  return { lines, items };
}

async function spaceOf(device: Device, kind: SpaceKind): Promise<string> {
  const spaces = (await caughtUp(device)).flatMap(({ row }) =>
    row.case === "space" ? [row.value] : [],
  );
  return spaces.find((space) => space.kind === kind)?.id ?? "";
}

async function newSharedSpace(device: Device, name = "Garden"): Promise<string> {
  const create = spaceCreate({ name, kind: SpaceKind.SHARED });
  await pushed(device, create);
  return idOf(create);
}

async function newTask(device: Device, spaceId: string, title = "Build the raised bed") {
  const task = itemCreate({ spaceId, title });
  await pushed(device, task);
  return idOf(task);
}

const noSuchLine = "There's no such line.";
const underNote = "A line can't go under a note, whose writing is on its pages.";

describe("a space's list lines", () => {
  it("adds a line between items, which every member who sees the space receives", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const { memberId } = await signIn(alex);
    const spaceId = await newSharedSpace(alexDevice);
    await newTask(alexDevice, spaceId);
    const madeOn = Date.UTC(2026, 11, 16, 9, 30);
    const line = listLineCreate(
      { spaceId, position: "VV", markdown: "## Spring **planting**" },
      { at: madeAt(madeOn) },
    );

    expect(await pushed(alexDevice, line)).toEqual([{ committed: true }]);

    for (const rows of [await samDevice.updates(), await caughtUp(samDevice)]) {
      const [received] = linesIn(rows);
      expect(received).toEqual(
        expect.objectContaining({
          id: idOf(line),
          spaceId,
          parentId: "",
          position: "VV",
          markdown: "## Spring **planting**",
          createdBy: memberId,
        }),
      );
      expect(received?.createdAt && timestampMs(received.createdAt)).toBe(madeOn);
    }
  });

  it("sends a personal space's lines only to its owner", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const personal = await spaceOf(alexDevice, SpaceKind.PERSONAL);
    const line = listLineCreate({ spaceId: personal });

    await pushed(alexDevice, line);

    expect(linesIn(await caughtUp(alexDevice)).map(({ id }) => id)).toEqual([idOf(line)]);
    expect(linesIn(await samDevice.updates())).toEqual([]);
    expect(linesIn(await caughtUp(samDevice))).toEqual([]);
    const refused = await pushed(
      samDevice,
      listLineChange({ case: "listLineEdit", value: { lineId: idOf(line), markdown: "Mine" } }),
      listLineCreate({ spaceId: personal }),
    );
    expect(refused).toEqual([{ refused: noSuchLine }, { refused: "There's no such space." }]);
  });

  it("refuses a line that isn't one line of Markdown, a bad position, id or space", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const samsSpace = await spaceOf(samDevice, SpaceKind.PERSONAL);
    const taskId = await newTask(alexDevice, spaceId);
    const used = listLineCreate({ spaceId });
    await pushed(alexDevice, used);

    const results = [];
    for (const change of [
      listLineCreate({ spaceId, markdown: "Seeds\nto buy" }),
      listLineCreate({ spaceId, markdown: "__Seeds__" }),
      listLineCreate({ spaceId, position: "V0" }),
      listLineCreate({ spaceId, position: "" }),
      listLineCreate({ spaceId, lineId: "seeds" }),
      listLineCreate({ spaceId, lineId: idOf(used) }),
      listLineCreate({ spaceId, lineId: taskId }),
      listLineCreate({ spaceId: samsSpace }),
      listLineCreate({ spaceId: newId() }),
    ]) {
      results.push(...(await pushed(alexDevice, change)));
    }

    expect(results).toEqual([
      { refused: "A line's text can't hold line breaks." },
      {
        refused:
          "A line's Markdown can only hold its type, bold and italic, with anything else escaped.",
      },
      {
        refused:
          "A line's position must be made of 0-9, A-Z and a-z, not end in 0, and be at most 1,000 characters.",
      },
      {
        refused:
          "A line's position must be made of 0-9, A-Z and a-z, not end in 0, and be at most 1,000 characters.",
      },
      { refused: "A line's id must be a UUID version 7." },
      { refused: "A line or an item with this id already exists." },
      { refused: "A line or an item with this id already exists." },
      { refused: "There's no such space." },
      { refused: "There's no such space." },
    ]);
  });

  it("refuses an item whose id a line has, or had", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const kept = listLineCreate({ spaceId });
    const deleted = listLineCreate({ spaceId });
    await pushed(device, kept, deleted);
    await pushed(
      device,
      listLineChange({ case: "listLineDelete", value: { lineId: idOf(deleted) } }),
    );

    const results = await pushed(
      device,
      itemCreate({ spaceId, itemId: idOf(kept) }),
      itemCreate({ spaceId, itemId: idOf(deleted) }),
    );

    expect(results).toEqual([
      { refused: "An item with this id already exists." },
      { refused: "An item with this id already exists." },
    ]);
  });

  it("puts a line under a task in its space, never under a note or an item in another space", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const otherSpace = await newSharedSpace(device, "Home");
    const taskId = await newTask(device, spaceId);
    const elsewhere = await newTask(device, otherSpace);
    const note = itemCreate({ spaceId, kind: ItemKind.NOTE, title: "Bed plans" });
    await pushed(device, note);
    const under = listLineCreate({ spaceId, parentId: taskId, markdown: "- Sleepers" });

    const results = await pushed(
      device,
      under,
      listLineCreate({ spaceId, parentId: elsewhere }),
      listLineCreate({ spaceId, parentId: idOf(note) }),
      listLineCreate({ spaceId, parentId: newId() }),
    );

    expect(results).toEqual([
      { committed: true },
      { refused: "A line goes under an item in its space." },
      { refused: underNote },
      { refused: "There's no such item to go under." },
    ]);
    const { lines } = await heldBy(device);
    expect(lines.get(idOf(under))?.parentId).toBe(taskId);
  });

  it("adds nothing under an item deleted meanwhile, as the line would go with it", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const taskId = await newTask(alexDevice, spaceId);
    await pushed(samDevice, itemDelete(taskId));
    const line = listLineCreate({ spaceId, parentId: taskId });

    expect(await pushed(alexDevice, line)).toEqual([{ committed: true }]);

    expect((await heldBy(alexDevice)).lines.size).toBe(0);
    const edited = await pushed(
      alexDevice,
      listLineChange({ case: "listLineEdit", value: { lineId: idOf(line), markdown: "Gone" } }),
    );
    expect(edited).toEqual([{ refused: noSuchLine }]);
  });

  it("puts a new item after every line and item at the end of its list", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const taskId = await newTask(device, spaceId);
    const atEnd = listLineCreate({ spaceId, position: "y" });
    const underTask = listLineCreate({ spaceId, parentId: taskId, position: "x" });
    await pushed(device, atEnd, underTask);

    const next = itemCreate({ spaceId });
    const subtask = itemCreate({ spaceId });
    await pushed(device, next, subtask, itemSetParent(idOf(subtask), taskId));

    const { items } = await heldBy(device);
    expect((items.get(idOf(next))?.position ?? "") > "y").toBe(true);
    expect((items.get(idOf(subtask))?.position ?? "") > "x").toBe(true);
  });
});

describe("editing, moving and deleting a line", () => {
  it("keeps the edit made last, even when an older one made offline arrives after it", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const line = listLineCreate({ spaceId }, { at: madeAt(Date.UTC(2026, 11, 16, 9)) });
    await pushed(alexDevice, line);
    const edit = (markdown: string, hour: number) =>
      listLineChange(
        { case: "listLineEdit", value: { lineId: idOf(line), markdown } },
        { at: madeAt(Date.UTC(2026, 11, 16, hour)) },
      );

    await pushed(samDevice, edit("# Seeds to buy", 11));
    expect(await pushed(alexDevice, edit("Seeds we have", 10))).toEqual([{ committed: true }]);

    expect((await heldBy(alexDevice)).lines.get(idOf(line))?.markdown).toBe("# Seeds to buy");
    expect(await pushed(alexDevice, edit("Seeds\nwe have", 12))).toEqual([
      { refused: "A line's text can't hold line breaks." },
    ]);
  });

  it("moves a line's parent and position together, and the move made last wins", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const taskId = await newTask(alexDevice, spaceId);
    const line = listLineCreate({ spaceId, position: "a" }, { at: madeAt(Date.UTC(2026, 11, 16)) });
    await pushed(alexDevice, line);
    const move = (parentId: string, position: string, hour: number) =>
      listLineChange(
        { case: "listLineMove", value: { lineId: idOf(line), parentId, position } },
        { at: madeAt(Date.UTC(2026, 11, 16, hour)) },
      );

    expect(await pushed(samDevice, move(taskId, "V", 11))).toEqual([{ committed: true }]);
    expect(await pushed(alexDevice, move("", "U", 10))).toEqual([{ committed: true }]);

    const moved = (await heldBy(alexDevice)).lines.get(idOf(line));
    expect([moved?.parentId, moved?.position]).toEqual([taskId, "V"]);
  });

  it("refuses moving a line under a note, an item in another space, or to a bad position", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const elsewhere = await newTask(device, await newSharedSpace(device, "Home"));
    const note = itemCreate({ spaceId, kind: ItemKind.NOTE, title: "Bed plans" });
    const line = listLineCreate({ spaceId });
    await pushed(device, note, line);

    const results = [];
    for (const value of [
      { lineId: idOf(line), parentId: idOf(note), position: "V" },
      { lineId: idOf(line), parentId: elsewhere, position: "V" },
      { lineId: idOf(line), parentId: "", position: "V0" },
      { lineId: newId(), parentId: "", position: "V" },
    ]) {
      results.push(...(await pushed(device, listLineChange({ case: "listLineMove", value }))));
    }

    expect(results).toEqual([
      { refused: underNote },
      { refused: "A line goes under an item in its space." },
      {
        refused:
          "A line's position must be made of 0-9, A-Z and a-z, not end in 0, and be at most 1,000 characters.",
      },
      { refused: noSuchLine },
    ]);
  });

  it("deletes a line for every member, and deleting it again, or changing it, has no effect", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const line = listLineCreate({ spaceId });
    await pushed(alexDevice, line);
    await samDevice.updates();
    const lineId = idOf(line);

    expect(
      await pushed(alexDevice, listLineChange({ case: "listLineDelete", value: { lineId } })),
    ).toEqual([{ committed: true }]);

    expect(deletedIn(await samDevice.updates(), RowKind.LIST_LINE)).toEqual([lineId]);
    expect(deletedIn(await caughtUp(samDevice), RowKind.LIST_LINE)).toEqual([lineId]);
    const again = await pushed(
      samDevice,
      listLineChange({ case: "listLineDelete", value: { lineId } }),
      listLineChange({ case: "listLineEdit", value: { lineId, markdown: "Back" } }),
      listLineChange({ case: "listLineMove", value: { lineId, parentId: "", position: "W" } }),
      listLineChange({ case: "listLineToTask", value: { lineId, title: "Back" } }),
    );
    expect(again).toEqual([
      { committed: true },
      { committed: true },
      { committed: true },
      { committed: true },
    ]);
    expect(await heldBy(samDevice)).toEqual({ lines: new Map(), items: new Map() });
  });
});

describe("lines under an item", () => {
  it("are deleted with the item, for every member", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const taskId = await newTask(alexDevice, spaceId);
    const subtask = itemCreate({ spaceId });
    const underTask = listLineCreate({ spaceId, parentId: taskId });
    const underSubtask = listLineCreate({ spaceId, parentId: idOf(subtask) });
    const atTop = listLineCreate({ spaceId });
    await pushed(
      alexDevice,
      subtask,
      itemSetParent(idOf(subtask), taskId),
      underTask,
      underSubtask,
      atTop,
    );
    await samDevice.updates();

    await pushed(alexDevice, itemDelete(taskId));

    expect(deletedIn(await samDevice.updates(), RowKind.LIST_LINE)).toEqual([idOf(underTask)]);
    const held = await heldBy(samDevice);
    expect([...held.lines.keys()].sort()).toEqual([idOf(atTop), idOf(underSubtask)].sort());
    expect(held.items.get(idOf(subtask))?.parentId).toBe("");
  });

  it("are deleted with items deleted together, deepest first", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const taskId = await newTask(device, spaceId);
    const subtask = itemCreate({ spaceId });
    await pushed(
      device,
      subtask,
      itemSetParent(idOf(subtask), taskId),
      listLineCreate({ spaceId, parentId: taskId }),
      listLineCreate({ spaceId, parentId: idOf(subtask) }),
    );

    await pushed(device, ...together([itemDelete(idOf(subtask)), itemDelete(taskId)]));

    expect(await heldBy(device)).toEqual({ lines: new Map(), items: new Map() });
  });

  it("move with the item to another space, out of sight of those who can't see it", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const personal = await spaceOf(alexDevice, SpaceKind.PERSONAL);
    const taskId = await newTask(alexDevice, spaceId);
    const subtask = itemCreate({ spaceId });
    const line = listLineCreate({ spaceId, parentId: idOf(subtask) });
    await pushed(alexDevice, subtask, itemSetParent(idOf(subtask), taskId), line);
    await samDevice.updates();

    await pushed(alexDevice, itemMove(taskId, personal));

    expect(deletedIn(await samDevice.updates(), RowKind.LIST_LINE)).toEqual([idOf(line)]);
    expect((await heldBy(samDevice)).lines.size).toBe(0);
    expect((await heldBy(alexDevice)).lines.get(idOf(line))?.spaceId).toBe(personal);

    await pushed(alexDevice, itemMove(taskId, spaceId));

    expect((await heldBy(samDevice)).lines.get(idOf(line))?.spaceId).toBe(spaceId);
  });
});

describe("turning a line into a task, and back", () => {
  it("keeps its id, space, parent, position and maker, in one change", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const { memberId } = await signIn(alex);
    const spaceId = await newSharedSpace(alexDevice);
    const taskId = await newTask(alexDevice, spaceId);
    const madeOn = Date.UTC(2026, 11, 16, 9);
    const line = listLineCreate(
      { spaceId, parentId: taskId, position: "a", markdown: "Measure the **east** bed" },
      { at: madeAt(madeOn) },
    );
    await pushed(alexDevice, line);
    await samDevice.updates();
    const lineId = idOf(line);

    const turned = await pushed(
      samDevice,
      listLineChange({
        case: "listLineToTask",
        value: { lineId, title: "  Measure the east bed  " },
      }),
    );

    expect(turned).toEqual([{ committed: true }]);
    const updates = await alexDevice.updates();
    expect(deletedIn(updates, RowKind.LIST_LINE)).toEqual([lineId]);
    const [task] = itemsIn(updates);
    expect(task).toEqual(
      expect.objectContaining({
        id: lineId,
        kind: ItemKind.TASK,
        spaceId,
        parentId: taskId,
        position: "a",
        title: "Measure the east bed",
        createdBy: memberId,
      }),
    );
    expect(task?.createdAt && timestampMs(task.createdAt)).toBe(madeOn);

    const back = await pushed(
      alexDevice,
      listLineChange({
        case: "taskToListLine",
        value: { itemId: lineId, markdown: "Measure the *east* bed" },
      }),
    );

    expect(back).toEqual([{ committed: true }]);
    const again = await samDevice.updates();
    expect(deletedIn(again, RowKind.ITEM)).toEqual([lineId]);
    expect(linesIn(again)).toEqual([
      expect.objectContaining({
        id: lineId,
        spaceId,
        parentId: taskId,
        position: "a",
        markdown: "Measure the *east* bed",
        createdBy: memberId,
      }),
    ]);
  });

  it("turns the same line back and forth, and a device catching up holds what it is now", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const line = listLineCreate({ spaceId, position: "b" });
    await pushed(device, line);
    const lineId = idOf(line);
    const toTask = () =>
      listLineChange({ case: "listLineToTask", value: { lineId, title: "Sow" } });
    const toLine = () =>
      listLineChange({ case: "taskToListLine", value: { itemId: lineId, markdown: "Sow" } });

    expect(await pushed(device, toTask(), toLine(), toTask())).toEqual([
      { committed: true },
      { committed: true },
      { committed: true },
    ]);

    const { lines, items } = await heldBy(device);
    expect([...lines.keys()]).toEqual([]);
    expect([items.get(lineId)?.title, items.get(lineId)?.position]).toEqual(["Sow", "b"]);
    expect(await pushed(device, toLine())).toEqual([{ committed: true }]);
    expect((await heldBy(device)).lines.get(lineId)?.markdown).toBe("Sow");
    expect((await heldBy(device)).items.size).toBe(0);
  });

  it("refuses a task that has anything to lose, so a tick made meanwhile is kept", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const note = itemCreate({ spaceId, kind: ItemKind.NOTE, title: "Ideas" });
    const notePage = itemPageId(idOf(note));
    await pushed(
      device,
      note,
      pageCreate({ pageId: notePage, kind: PageKind.ITEM, itemId: idOf(note), ...a4Portrait }),
    );
    const kept = async (changes: (itemId: string) => ChangeInit[]) => {
      const itemId = await newTask(device, spaceId);
      await pushed(device, ...changes(itemId));
      return itemId;
    };
    const tasks = [
      await kept((itemId) => [taskTick({ itemId })]),
      await kept((itemId) => [itemSetDate(itemId, "2026-12-19")]),
      await kept((itemId) => [stickerPlace({ pageId: notePage, itemId })]),
      await kept((itemId) => [listLineCreate({ spaceId, parentId: itemId })]),
      await kept((itemId) => {
        const subtask = itemCreate({ spaceId });
        return [subtask, itemSetParent(idOf(subtask), itemId)];
      }),
    ];

    const results = [];
    for (const itemId of [...tasks, idOf(note)]) {
      const turn = listLineChange({ case: "taskToListLine", value: { itemId, markdown: "Sow" } });
      results.push(...(await pushed(device, turn)));
    }

    const notPlain =
      "Only a task with nothing to lose can be turned into a line: no ticks, stickers, date, or " +
      "anything under it.";
    expect(results).toEqual([
      ...tasks.map(() => ({ refused: notPlain })),
      { refused: "Only a task can be turned into a line." },
    ]);
    const { lines, items } = await heldBy(device);
    expect(tasks.every((itemId) => items.has(itemId) && !lines.has(itemId))).toBe(true);
  });

  it("turns a line under an event into a task under it, which stays out of Google", async () => {
    const device = await connect(alex, true);
    const spaceId = await newSharedSpace(device);
    await work();
    const event = itemCreate({
      spaceId,
      kind: ItemKind.EVENT,
      title: "Plant the beds",
      startsOn: "2026-12-19",
      endsOn: "2026-12-19",
    });
    const line = listLineCreate({ spaceId, parentId: idOf(event), markdown: "Bring the trowel" });
    await pushed(device, event, line);
    await work();

    const results = await pushed(
      device,
      listLineChange({ case: "listLineToTask", value: { lineId: idOf(line), title: "Trowel" } }),
    );
    await work();

    expect(results).toEqual([{ committed: true }]);
    const { items } = await heldBy(device);
    expect(items.get(idOf(line))).toMatchObject({ kind: ItemKind.TASK, parentId: idOf(event) });
    const inGoogle = [...fakeGoogle.calendars.keys()].flatMap((id) => fakeGoogle.eventsOf(id));
    expect(inGoogle.map(({ summary }) => summary)).toEqual(["Plant the beds"]);
  });

  it("refuses a blank title, Markdown that isn't a line, and a line that isn't there", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const line = listLineCreate({ spaceId });
    await pushed(device, line);
    const taskId = await newTask(device, spaceId);

    const results = [];
    for (const change of [
      listLineChange({ case: "listLineToTask", value: { lineId: idOf(line), title: "   " } }),
      listLineChange({ case: "taskToListLine", value: { itemId: taskId, markdown: "Dig\nSow" } }),
      listLineChange({ case: "listLineToTask", value: { lineId: newId(), title: "Dig" } }),
    ]) {
      results.push(...(await pushed(device, change)));
    }

    expect(results).toEqual([
      { refused: "A title can't be blank." },
      { refused: "A line's text can't hold line breaks." },
      { refused: noSuchLine },
    ]);
  });
});

describe("lines in an archived space", () => {
  it("refuses every change to them, turning included", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const taskId = await newTask(device, spaceId);
    const line = listLineCreate({ spaceId });
    await pushed(device, line);
    await pushed(device, spaceSetArchived(spaceId, true));
    const lineId = idOf(line);

    const results = [];
    for (const change of [
      listLineCreate({ spaceId }),
      listLineChange({ case: "listLineEdit", value: { lineId, markdown: "Seeds" } }),
      listLineChange({ case: "listLineMove", value: { lineId, parentId: taskId, position: "W" } }),
      listLineChange({ case: "listLineDelete", value: { lineId } }),
      listLineChange({ case: "listLineToTask", value: { lineId, title: "Seeds" } }),
      listLineChange({ case: "taskToListLine", value: { itemId: taskId, markdown: "Seeds" } }),
    ]) {
      results.push(...(await pushed(device, change)));
    }

    const archived = { refused: "This space is archived. Restore it to change it." };
    expect(results).toEqual(Array.from({ length: 6 }, () => archived));
  });
});

describe("storage from before tasks and events opened as their document", () => {
  it("writes a task's description as its document's first lines, and buries task and event pages", async () => {
    const { memberId } = await signIn(alex);
    const alexDevice = await connect(alex, true);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    await work();
    const shed = await newTask(alexDevice, spaceId, "Paint the shed");
    const paint = itemCreate({ spaceId, title: "Buy paint" });
    const planting = itemCreate({
      spaceId,
      kind: ItemKind.EVENT,
      title: "Plant the beds",
      startsOn: "2026-12-19",
      endsOn: "2026-12-19",
    });
    const ideas = itemCreate({ spaceId, kind: ItemKind.NOTE, title: "Ideas" });
    const ideasPage = itemPageId(idOf(ideas));
    const onIdeas = stickerPlace({ pageId: ideasPage, itemId: shed });
    await pushed(
      alexDevice,
      paint,
      itemSetParent(idOf(paint), shed),
      planting,
      ideas,
      pageCreate({ pageId: ideasPage, kind: PageKind.ITEM, itemId: idOf(ideas), ...a4Portrait }),
      onIdeas,
    );
    await work();
    const cursor = Number((await samDevice.catchUp()).at(-1)?.cursor);
    const buried = [itemPageId(shed), itemPageId(idOf(planting))];
    const [stickerId, groupId, blockId] = [newId(), newId(), newId()];

    await runInDurableObject(theHousehold(), async (_, { storage }) => {
      const { sql } = storage;
      sql.exec(
        "UPDATE items SET description = ? WHERE id = ?",
        "Two coats.\n\n  Green, like the door. ",
        shed,
      );
      for (const pageId of buried) {
        sql.exec(
          `INSERT INTO pages (id, kind, item_id, width, height, created_by, created_at, seq)
           VALUES (?, 'item', ?, 595, 842, ?, 0, 1)`,
          pageId,
          pageId.slice("item:".length),
          memberId,
        );
      }
      sql.exec(
        `INSERT INTO stickers (id, page_id, x, y, kind, item_id, placed_at, placed_change_id,
           placed_by, seq)
         VALUES (?, ?, 36, 36, 'task', ?, 0, '', ?, 1)`,
        stickerId,
        buried[0],
        idOf(paint),
        memberId,
      );
      sql.exec(
        `INSERT INTO text_groups (id, page_id, x, y, width, placed_at, placed_change_id, placed_by,
           width_at, width_change_id, created_by, created_at, seq)
         VALUES (?, ?, 36, 400, 200, 0, '', ?, 0, '', ?, 0, 1)`,
        groupId,
        buried[1],
        memberId,
        memberId,
      );
      sql.exec(
        `INSERT INTO text_blocks (id, group_id, block_order, order_at, order_change_id, markdown,
           markdown_at, markdown_change_id, created_by, created_at, seq)
         VALUES (?, ?, 'V', 0, '', 'Bring the trowel', 0, '', ?, 0, 1)`,
        blockId,
        groupId,
        memberId,
      );
      const documents = householdMigrations.find(
        (migration) => typeof migration === "function" && String(migration).includes("documents"),
      );
      if (typeof documents === "function") documents(sql);
      runJobs(storage, { "move task descriptions into documents": moveDescriptionsIntoDocuments });
    });

    const rows = await caughtUp(samDevice, cursor);
    expect(deletedIn(rows, RowKind.PAGE)).toEqual([...buried].sort());
    expect(deletedIn(rows, RowKind.STICKER)).toEqual([stickerId]);
    expect(deletedIn(rows, RowKind.TEXT_GROUP)).toEqual([groupId]);
    expect(deletedIn(rows, RowKind.TEXT_BLOCK)).toEqual([blockId]);
    const { lines, items } = await heldBy(samDevice);
    expect(items.get(shed)?.description).toBe("");
    const document = [...lines.values(), ...items.values()]
      .filter(({ parentId }) => parentId === shed)
      .sort(byPosition)
      .map((each) => ("markdown" in each ? each.markdown : each.title));
    expect(document).toEqual(["Two coats.", "Green, like the door.", "Buy paint"]);
    const onNotes = (await caughtUp(samDevice)).flatMap(({ row }) =>
      row.case === "sticker" && row.value.pageId.startsWith("item:") ? [row.value.id] : [],
    );
    expect(onNotes).toEqual([idOf(onIdeas)]);
  });
});
