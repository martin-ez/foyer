import { reset, runInDurableObject } from "cloudflare:test";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { a4Portrait, byPosition, itemPageId, newId, orderBetween } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ChangeResult, type Row, RowKind } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it } from "vitest";
import { theHousehold } from "../src/household";
import { householdMigrations } from "../src/migrations";
import {
  Device,
  idOf,
  itemCreate,
  itemDelete,
  itemMove,
  itemSetDate,
  itemSetDescription,
  itemSetParent,
  itemSetPosition,
  itemSetRepeat,
  itemSetTime,
  itemSetTitle,
  madeAt,
  pageCreate,
  signIn,
  spaceCreate,
  stickerPlace,
  taskTick,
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

function itemsIn(rows: Row[]) {
  return rows.flatMap(({ row }) => (row.case === "item" ? [row.value] : []));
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
  return idOf(create);
}

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

describe("creating tasks", () => {
  it("creates a task with a trimmed title and sends it to the devices that see its space", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const { memberId } = await signIn(alex);
    const spaceId = await newSharedSpace(alexDevice);
    await samDevice.updates();
    const madeOn = Date.UTC(2026, 10, 17, 9, 30);

    const create = itemCreate(
      { spaceId, title: "  Buy milk ", date: "2026-11-18" },
      { at: madeAt(madeOn) },
    );
    const committed = await alexDevice.push(create);

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      const [item] = itemsIn(await device.updates());
      expect(item).toEqual(
        expect.objectContaining({
          id: idOf(create),
          kind: ItemKind.TASK,
          spaceId,
          title: "Buy milk",
          date: "2026-11-18",
          createdBy: memberId,
        }),
      );
      expect(item?.createdAt && timestampMs(item.createdAt)).toBe(madeOn);
    }
  });

  it("sends a task in an Inbox or a personal space only to its owner's devices", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const inbox = await spaceOwnedBy(alexDevice, SpaceKind.INBOX);
    const personal = await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL);
    await samDevice.updates();

    const creates = [itemCreate({ spaceId: inbox }), itemCreate({ spaceId: personal })];
    await alexDevice.push(...creates);

    expect(itemsIn(await alexDevice.updates()).map(({ id }) => id)).toEqual(creates.map(idOf));
    expect(itemsIn(await samDevice.updates())).toEqual([]);
    const caughtUp = async (device: Device) =>
      itemsIn((await device.catchUp()).flatMap(({ rows }) => rows)).map(({ id }) => id);
    expect(await caughtUp(alexDevice)).toEqual(creates.map(idOf));
    expect(await caughtUp(samDevice)).toEqual([]);
  });

  it("leaves a task without a date with an empty date", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);

    await device.push(itemCreate({ spaceId: inbox }));

    expect(itemsIn(await device.updates())).toEqual([
      expect.objectContaining({ title: "Buy milk", description: "", date: "" }),
    ]);
  });

  it.each([
    ["a blank title", { title: "   " }, "A title can't be blank."],
    [
      "an event with a blank title",
      { kind: ItemKind.EVENT, title: "", startsOn: "2026-11-20", endsOn: "2026-11-20" },
      "A title can't be blank.",
    ],
    [
      "a title over 500 characters",
      { title: "a".repeat(501) },
      "A title can't be longer than 500 characters.",
    ],
    [
      "a date that isn't a day",
      { date: "2026-02-30" },
      "A task's date must be a day, as in “2026-11-17”.",
    ],
    [
      "an item of no kind",
      { kind: ItemKind.UNSPECIFIED },
      "An item must be a task, an event, a note or a budget item.",
    ],
    [
      "a time on a note",
      { kind: ItemKind.NOTE, startsOn: "2026-11-20", endsOn: "2026-11-20" },
      "Only events have a time.",
    ],
    [
      "an event in a space without a Google calendar",
      {
        kind: ItemKind.EVENT,
        startsOn: "2026-11-20",
        endsOn: "2026-11-20",
      },
      "An event can only go in a space with a Google calendar.",
    ],
    [
      "a time on a task",
      { startsOn: "2026-11-20", endsOn: "2026-11-20" },
      "Only events have a time.",
    ],
    [
      "an id that isn't a UUID version 7",
      { itemId: "task-1" },
      "An item's id must be a UUID version 7.",
    ],
  ])("refuses %s", async (_, change, reason) => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);

    const committed = await device.push(itemCreate({ spaceId: inbox, ...change }));

    expect(resultOf(committed.results[0])).toEqual({ refused: reason });
    expect(await device.updates()).toEqual([]);
  });

  it("refuses a task in a space the member doesn't see, or one that doesn't exist", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const alexsInbox = await spaceOwnedBy(alexDevice, SpaceKind.INBOX);

    const committed = await samDevice.push(
      itemCreate({ spaceId: alexsInbox }),
      itemCreate({ spaceId: newId() }),
    );

    expect(committed.results.map(resultOf)).toEqual([
      { refused: "There's no such space." },
      { refused: "There's no such space." },
    ]);
    expect(itemsIn(await alexDevice.updates())).toEqual([]);
  });

  it("refuses a task whose id another item has", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const first = itemCreate({ spaceId: inbox });
    await device.push(first);

    const committed = await device.push(itemCreate({ spaceId: inbox, itemId: idOf(first) }));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "An item with this id already exists.",
    });
  });
});

function deletedIn(rows: Row[], kind: RowKind) {
  return rows.flatMap(({ row }) =>
    row.case === "deleted" && row.value.kind === kind ? [row.value.id] : [],
  );
}

async function rowsCaughtUpBy(device: Device, cursor = 0) {
  return (await device.catchUp(cursor)).flatMap(({ rows }) => rows);
}

function bodyPage(itemId: string) {
  return pageCreate({ pageId: itemPageId(itemId), kind: PageKind.ITEM, itemId, ...a4Portrait });
}

function kindsIn(rows: Row[]) {
  return rows.map(({ row }) => row.case);
}

async function newTask(device: Device, spaceId: string, title = "Buy milk") {
  const create = itemCreate({ spaceId, title }, { at: madeAt(Date.now() - 60_000) });
  await device.push(create);
  await device.updates();
  return idOf(create);
}

describe("editing tasks", () => {
  it("changes a task's title and date for every device that sees its space", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const itemId = await newTask(alexDevice, spaceId);
    await samDevice.updates();

    const committed = await samDevice.push(
      itemSetTitle(itemId, " Buy oat milk  "),
      itemSetDate(itemId, "2026-11-20"),
    );

    expect(committed.results.map(resultOf)).toEqual([{ committed: true }, { committed: true }]);
    for (const device of [alexDevice, samDevice]) {
      expect(itemsIn(await device.updates()).at(-1)).toEqual(
        expect.objectContaining({ title: "Buy oat milk", description: "", date: "2026-11-20" }),
      );
    }
  });

  it("refuses a description on a task, whose words are lines of its document", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const itemId = await newTask(device, inbox);
    const described = itemCreate({ spaceId: inbox, title: "Call the plumber", description: "Hi" });

    const committed = await device.push(
      described,
      itemSetDescription(itemId, "From the corner shop"),
      itemSetDescription(itemId, ""),
    );

    const refused = "A task has no description: its words are lines of its document.";
    expect(committed.results.map(resultOf)).toEqual([
      { refused },
      { refused },
      { committed: true },
    ]);
    expect(itemsIn(await device.updates()).map(({ id }) => id)).toEqual([itemId]);
  });

  it("clears a task's date", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const create = itemCreate(
      { spaceId: inbox, date: "2026-11-20" },
      { at: madeAt(Date.now() - 1000) },
    );
    await device.push(create);

    await device.push(itemSetDate(idOf(create), ""));

    expect(itemsIn(await device.updates()).at(-1)).toEqual(expect.objectContaining({ date: "" }));
  });

  it("keeps both changes when two devices change different fields offline", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const itemId = await newTask(alexDevice, spaceId);
    await samDevice.updates();

    await alexDevice.push(itemSetDate(itemId, "2026-11-20", { at: madeAt(Date.now() - 20_000) }));
    await samDevice.push(itemSetTitle(itemId, "Buy oat milk", { at: madeAt(Date.now() - 30_000) }));

    const [item] = itemsIn(await rowsCaughtUpBy(alexDevice));
    expect(item).toEqual(expect.objectContaining({ title: "Buy oat milk", date: "2026-11-20" }));
  });

  it("keeps the change made last when two devices change the same field offline", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const itemId = await newTask(alexDevice, spaceId);
    await samDevice.updates();
    await alexDevice.push(itemSetTitle(itemId, "Later", { at: madeAt(Date.now() - 10_000) }));
    await Promise.all([alexDevice.updates(), samDevice.updates()]);

    const committed = await samDevice.push(
      itemSetTitle(itemId, "Earlier", { at: madeAt(Date.now() - 20_000) }),
    );

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    expect(itemsIn(await samDevice.updates())).toEqual([
      expect.objectContaining({ title: "Later" }),
    ]);
    expect(await alexDevice.updates()).toEqual([]);
  });

  it.each([
    ["a blank title", itemSetTitle, "  ", "A title can't be blank."],
    [
      "a title over 500 characters",
      itemSetTitle,
      "a".repeat(501),
      "A title can't be longer than 500 characters.",
    ],
    [
      "a description over 10,000 characters",
      itemSetDescription,
      "a".repeat(10_001),
      "A description can't be longer than 10,000 characters.",
    ],
    [
      "a date that isn't a day",
      itemSetDate,
      "tomorrow",
      "A task's date must be a day, as in “2026-11-17”.",
    ],
    [
      "a time that isn't hours and minutes",
      itemSetTime,
      "7pm",
      "A task's time must be hours and minutes, as in “19:00”.",
    ],
    [
      "a time with seconds",
      itemSetTime,
      "19:00:00",
      "A task's time must be hours and minutes, as in “19:00”.",
    ],
  ])("refuses %s", async (_, change, value, reason) => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const itemId = await newTask(device, inbox);

    const committed = await device.push(change(itemId, value));

    expect(resultOf(committed.results[0])).toEqual({ refused: reason });
  });

  it("refuses a new task with a description over 10,000 characters", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);

    const committed = await device.push(
      itemCreate({ spaceId: inbox, description: "a".repeat(10_001) }),
    );

    expect(resultOf(committed.results[0])).toEqual({
      refused: "A description can't be longer than 10,000 characters.",
    });
  });

  it("refuses changing a task in a space the member doesn't see, as if it didn't exist", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const inbox = await spaceOwnedBy(alexDevice, SpaceKind.INBOX);
    const itemId = await newTask(alexDevice, inbox);

    const committed = await samDevice.push(itemSetTitle(itemId, "Mine now"), itemDelete(itemId));

    expect(committed.results.map(resultOf)).toEqual([
      { refused: "There's no such item." },
      { refused: "There's no such item." },
    ]);
  });

  it("has no effect on a deleted task, and sends the device its deletion", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const itemId = await newTask(device, inbox);
    await device.push(itemDelete(itemId));
    await device.updates();

    const committed = await device.push(itemSetTitle(itemId, "Too late"));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    expect(deletedIn(await device.updates(), RowKind.ITEM)).toEqual([itemId]);
  });
});

describe("times of day on tasks", () => {
  async function datedTask(device: Device, spaceId: string) {
    const create = itemCreate({ spaceId, date: "2026-11-20" }, { at: madeAt(Date.now() - 60_000) });
    await device.push(create);
    await device.updates();
    return idOf(create);
  }

  it("sets a task's time for every device that sees its space, and clears it", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const itemId = await datedTask(alexDevice, spaceId);
    await samDevice.updates();

    const committed = await samDevice.push(itemSetTime(itemId, "19:00"));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      expect(itemsIn(await device.updates()).at(-1)).toEqual(
        expect.objectContaining({ date: "2026-11-20", time: "19:00" }),
      );
    }

    await alexDevice.push(itemSetTime(itemId, ""));

    expect(itemsIn(await samDevice.updates()).at(-1)).toEqual(
      expect.objectContaining({ date: "2026-11-20", time: "" }),
    );
  });

  it("leaves a new task without a time", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    await datedTask(device, inbox);

    const [item] = itemsIn(await rowsCaughtUpBy(device));
    expect(item?.time).toBe("");
  });

  it("refuses a time on a task without a date, but lets it clear one", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const itemId = await newTask(device, inbox);

    const refused = await device.push(itemSetTime(itemId, "19:00"));
    const cleared = await device.push(itemSetTime(itemId, ""));

    expect(resultOf(refused.results[0])).toEqual({
      refused: "A task needs a date to have a time.",
    });
    expect(resultOf(cleared.results[0])).toEqual({ committed: true });
  });

  it("clears a task's time with its date, and ignores an earlier time sent afterwards", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const itemId = await datedTask(device, inbox);
    await device.push(itemSetTime(itemId, "19:00", { at: madeAt(Date.now() - 30_000) }));

    await device.push(itemSetDate(itemId, "", { at: madeAt(Date.now() - 10_000) }));
    const late = await device.push(
      itemSetTime(itemId, "08:30", { at: madeAt(Date.now() - 20_000) }),
    );

    expect(resultOf(late.results[0])).toEqual({ committed: true });
    const [item] = itemsIn(await rowsCaughtUpBy(device));
    expect(item).toEqual(expect.objectContaining({ date: "", time: "" }));
  });

  it("keeps the time set last when two devices set it offline", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const itemId = await datedTask(alexDevice, spaceId);

    await alexDevice.push(itemSetTime(itemId, "19:00", { at: madeAt(Date.now() - 10_000) }));
    await samDevice.push(itemSetTime(itemId, "08:30", { at: madeAt(Date.now() - 20_000) }));

    const [item] = itemsIn(await rowsCaughtUpBy(samDevice));
    expect(item?.time).toBe("19:00");
  });

  it("keeps a task's time when its date changes, or it's ticked to its next date", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const itemId = await datedTask(device, inbox);
    await device.push(itemSetTime(itemId, "07:15"), itemSetRepeat(itemId, "FREQ=DAILY"));

    await device.push(itemSetDate(itemId, "2026-11-21"));
    await device.push(taskTick({ itemId, occurrence: "2026-11-21", nextDate: "2026-11-22" }));

    const [item] = itemsIn(await rowsCaughtUpBy(device));
    expect(item).toEqual(expect.objectContaining({ date: "2026-11-22", time: "07:15" }));
  });
});

describe("moving tasks", () => {
  it("moves a task between shared spaces for every member", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const from = await newSharedSpace(alexDevice);
    const to = await newSharedSpace(alexDevice);
    const itemId = await newTask(alexDevice, from);
    await samDevice.updates();

    const committed = await samDevice.push(itemMove(itemId, to));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      expect(itemsIn(await device.updates())).toEqual([
        expect.objectContaining({ id: itemId, spaceId: to }),
      ]);
    }
  });

  it("tells other members' devices to drop a task moved into someone's own space", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const shared = await newSharedSpace(alexDevice);
    const inbox = await spaceOwnedBy(alexDevice, SpaceKind.INBOX);
    const itemId = await newTask(alexDevice, shared);
    await samDevice.updates();
    const [samCaughtUp] = (await samDevice.catchUp()).slice(-1);

    await alexDevice.push(itemMove(itemId, inbox));

    expect(itemsIn(await alexDevice.updates())).toEqual([
      expect.objectContaining({ id: itemId, spaceId: inbox }),
    ]);
    const live = await samDevice.updates();
    expect(itemsIn(live)).toEqual([]);
    expect(deletedIn(live, RowKind.ITEM)).toEqual([itemId]);
    const caughtUp = await rowsCaughtUpBy(samDevice, Number(samCaughtUp?.cursor));
    expect(itemsIn(caughtUp)).toEqual([]);
    expect(deletedIn(caughtUp, RowKind.ITEM)).toEqual([itemId]);
    expect(itemsIn(await rowsCaughtUpBy(alexDevice)).map(({ id }) => id)).toEqual([itemId]);
  });

  it("sends a task back to other members' devices when it moves back to a shared space", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const shared = await newSharedSpace(alexDevice);
    const personal = await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL);
    const itemId = await newTask(alexDevice, shared);
    await alexDevice.push(itemMove(itemId, personal, { at: madeAt(Date.now() - 20_000) }));
    await samDevice.updates();
    const [hidden] = (await samDevice.catchUp()).slice(-1);

    await alexDevice.push(itemMove(itemId, shared));

    expect(itemsIn(await samDevice.updates())).toEqual([
      expect.objectContaining({ id: itemId, spaceId: shared }),
    ]);
    const caughtUp = await rowsCaughtUpBy(samDevice, Number(hidden?.cursor));
    expect(itemsIn(caughtUp).map(({ id }) => id)).toEqual([itemId]);
    expect(deletedIn(caughtUp, RowKind.ITEM)).toEqual([]);
  });

  it("takes a task's completions with it, out of other members' sight and back", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const shared = await newSharedSpace(alexDevice);
    const inbox = await spaceOwnedBy(alexDevice, SpaceKind.INBOX);
    const itemId = await newTask(alexDevice, shared);
    const tick = taskTick({ itemId });
    await alexDevice.push(tick);
    await alexDevice.updates();
    await samDevice.updates();
    const [before] = (await samDevice.catchUp()).slice(-1);

    await alexDevice.push(itemMove(itemId, inbox, { at: madeAt(Date.now() - 20_000) }));

    expect(kindsIn(await alexDevice.updates()).sort()).toEqual(["completion", "item"]);
    for (const rows of [
      await samDevice.updates(),
      await rowsCaughtUpBy(samDevice, Number(before?.cursor)),
    ]) {
      expect(kindsIn(rows)).toEqual(["deleted", "deleted"]);
      expect(deletedIn(rows, RowKind.COMPLETION)).toEqual([idOf(tick)]);
    }

    await alexDevice.push(itemMove(itemId, shared));

    expect(kindsIn(await samDevice.updates()).sort()).toEqual(["completion", "item"]);
    const caughtUp = kindsIn(await rowsCaughtUpBy(samDevice));
    expect(caughtUp.filter((kind) => kind !== "member" && kind !== "space").sort()).toEqual([
      "completion",
      "item",
    ]);
  });

  it("refuses moving a task to a space the member doesn't see", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const shared = await newSharedSpace(alexDevice);
    const alexsInbox = await spaceOwnedBy(alexDevice, SpaceKind.INBOX);
    const itemId = await newTask(alexDevice, shared);

    const committed = await samDevice.push(itemMove(itemId, alexsInbox));

    expect(resultOf(committed.results[0])).toEqual({ refused: "There's no such space." });
  });

  it("keeps the move made last when two devices move a task offline", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const from = await newSharedSpace(alexDevice);
    const later = await newSharedSpace(alexDevice);
    const earlier = await newSharedSpace(alexDevice);
    const itemId = await newTask(alexDevice, from);
    await samDevice.updates();

    await alexDevice.push(itemMove(itemId, later, { at: madeAt(Date.now() - 10_000) }));
    await samDevice.push(itemMove(itemId, earlier, { at: madeAt(Date.now() - 20_000) }));

    expect(itemsIn(await rowsCaughtUpBy(samDevice))).toEqual([
      expect.objectContaining({ id: itemId, spaceId: later }),
    ]);
  });
});

describe("ordering tasks in a list", () => {
  async function listOf(device: Device, spaceId: string, parentId = "") {
    return itemsIn(await rowsCaughtUpBy(device))
      .filter((item) => item.spaceId === spaceId && item.parentId === parentId)
      .sort(byPosition)
      .map(({ id }) => id);
  }

  async function positionsOf(device: Device) {
    const items = itemsIn(await rowsCaughtUpBy(device));
    return new Map(items.map(({ id, position }) => [id, position]));
  }

  const notAPosition =
    "An item's position must be made of 0-9, A-Z and a-z, not end in 0, and be at most 1,000 characters.";

  it("puts each new task at the end of its space's list", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const first = await newTask(device, spaceId, "Buy milk");
    const second = await newTask(device, spaceId, "Water the plants");
    const third = await newTask(device, spaceId, "Call the plumber");

    expect(await listOf(device, spaceId)).toEqual([first, second, third]);
    expect([...(await positionsOf(device)).values()].every((position) => position !== "")).toBe(
      true,
    );
  });

  it("moves a task in its list for every device that sees its space", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const milk = await newTask(alexDevice, spaceId, "Buy milk");
    const plants = await newTask(alexDevice, spaceId, "Water the plants");
    const plumber = await newTask(alexDevice, spaceId, "Call the plumber");
    await samDevice.updates();
    const positions = await positionsOf(samDevice);
    const between = orderBetween(positions.get(milk) ?? null, positions.get(plants) ?? null);

    const committed = await samDevice.push(itemSetPosition(plumber, between));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      expect(itemsIn(await device.updates())).toEqual([
        expect.objectContaining({ id: plumber, position: between }),
      ]);
      expect(await listOf(device, spaceId)).toEqual([milk, plumber, plants]);
    }
  });

  it("keeps the position set last when two devices move a task offline", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const milk = await newTask(alexDevice, spaceId, "Buy milk");
    const plants = await newTask(alexDevice, spaceId, "Water the plants");

    await alexDevice.push(itemSetPosition(plants, "1", { at: madeAt(Date.now() - 10_000) }));
    await samDevice.push(itemSetPosition(plants, "z", { at: madeAt(Date.now() - 20_000) }));

    expect(await listOf(samDevice, spaceId)).toEqual([plants, milk]);
  });

  it("orders tasks with the same position by their ids", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const milk = await newTask(device, spaceId, "Buy milk");
    const plants = await newTask(device, spaceId, "Water the plants");

    await device.push(itemSetPosition(plants, "W"), itemSetPosition(milk, "W"));

    expect(await listOf(device, spaceId)).toEqual([milk, plants].sort());
  });

  it.each(["", "W0", "W W", "Wé", "W".repeat(1_001)])(
    "refuses the position “%s”",
    async (position) => {
      const device = await connect(alex);
      const itemId = await newTask(device, await spaceOwnedBy(device, SpaceKind.INBOX));

      const committed = await device.push(itemSetPosition(itemId, position));

      expect(resultOf(committed.results[0])).toEqual({ refused: notAPosition });
      expect(await device.updates()).toEqual([]);
    },
  );

  it("refuses moving a task in a space the member doesn't see, as if it didn't exist", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const itemId = await newTask(alexDevice, await spaceOwnedBy(alexDevice, SpaceKind.INBOX));

    const committed = await samDevice.push(itemSetPosition(itemId, "W"));

    expect(resultOf(committed.results[0])).toEqual({ refused: "There's no such item." });
  });

  it("has no effect on a deleted task, and sends the device its deletion", async () => {
    const device = await connect(alex);
    const itemId = await newTask(device, await spaceOwnedBy(device, SpaceKind.INBOX));
    await device.push(itemDelete(itemId));
    await device.updates();

    const committed = await device.push(itemSetPosition(itemId, "W"));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    expect(deletedIn(await device.updates(), RowKind.ITEM)).toEqual([itemId]);
  });

  it("puts a task at the end of the list of the space it moves to", async () => {
    const device = await connect(alex);
    const from = await newSharedSpace(device);
    const to = await newSharedSpace(device);
    const moved = await newTask(device, from, "Call the plumber");
    const milk = await newTask(device, to, "Buy milk");
    const plants = await newTask(device, to, "Water the plants");
    await device.push(itemSetPosition(moved, "1"));

    await device.push(itemMove(moved, to));

    expect(await listOf(device, to)).toEqual([milk, plants, moved]);
  });

  it("puts an item at the end of its parent's list when put under it, and of its space's when taken out", async () => {
    const device = await connect(alex);
    const spaceId = await newSharedSpace(device);
    const party = await newTask(device, spaceId, "Party");
    const cake = await newTask(device, spaceId, "Bake a cake");
    const drinks = await newTask(device, spaceId, "Buy drinks");
    const shopping = await newTask(device, spaceId, "Shopping");
    await device.push(itemSetParent(drinks, party), itemSetPosition(cake, "1"));

    await device.push(itemSetParent(cake, party));
    const under = await listOf(device, spaceId, party);
    await device.push(itemSetParent(drinks, ""));

    expect(under).toEqual([drinks, cake]);
    expect(await listOf(device, spaceId)).toEqual([party, shopping, drinks]);
  });
});

describe("deleting tasks", () => {
  it("deletes a task and its stickers for every device that sees them", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await newSharedSpace(alexDevice);
    const holder = itemCreate({ spaceId, kind: ItemKind.NOTE, title: "Party" });
    const task = itemCreate({ spaceId });
    const place = stickerPlace({ pageId: itemPageId(idOf(holder)), itemId: idOf(task) });
    await alexDevice.push(holder, bodyPage(idOf(holder)), task, place);
    await samDevice.updates();

    const committed = await samDevice.push(itemDelete(idOf(task)));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      const live = await device.updates();
      expect(deletedIn(live, RowKind.ITEM)).toEqual([idOf(task)]);
      expect(deletedIn(live, RowKind.STICKER)).toEqual([idOf(place)]);
      const rows = await rowsCaughtUpBy(device);
      expect(itemsIn(rows).map(({ id }) => id)).toEqual([idOf(holder)]);
      expect(rows.some(({ row }) => row.case === "sticker")).toBe(false);
    }
  });

  it("deletes a task's completions with it", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const itemId = await newTask(alexDevice, await newSharedSpace(alexDevice));
    const tick = taskTick({ itemId });
    await alexDevice.push(tick);
    await samDevice.updates();

    await samDevice.push(itemDelete(itemId));

    for (const device of [alexDevice, samDevice]) {
      const live = await device.updates();
      expect(deletedIn(live, RowKind.COMPLETION)).toEqual([idOf(tick)]);
      expect(kindsIn(await rowsCaughtUpBy(device))).not.toContain("completion");
    }
  });

  it("sends a personal task's deletion only to its owner's devices", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const personal = await spaceOwnedBy(alexDevice, SpaceKind.PERSONAL);
    const itemId = await newTask(alexDevice, personal);
    await samDevice.updates();

    await alexDevice.push(itemDelete(itemId));

    expect(deletedIn(await alexDevice.updates(), RowKind.ITEM)).toEqual([itemId]);
    expect(await samDevice.updates()).toEqual([]);
    expect(deletedIn(await rowsCaughtUpBy(samDevice), RowKind.ITEM)).toEqual([]);
  });

  it("has no effect when the task was already deleted", async () => {
    const device = await connect(alex);
    const inbox = await spaceOwnedBy(device, SpaceKind.INBOX);
    const itemId = await newTask(device, inbox);
    await device.push(itemDelete(itemId));
    await device.updates();

    const committed = await device.push(itemDelete(itemId));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    expect(deletedIn(await device.updates(), RowKind.ITEM)).toEqual([itemId]);
  });
});

describe("storage from before lists", () => {
  it("orders each list as its stickers were, then takes spaces' pages away with what's on them", async () => {
    const { memberId } = await signIn(alex);
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const home = await newSharedSpace(alexDevice);
    const created = ["Milk", "Plants", "Party", "Plumber", "Unplaced", "Drinks", "Cake"].map(
      (title) => itemCreate({ spaceId: home, title }),
    );
    const [milkId, plantsId, partyId, plumberId, unplacedId, drinksId, cakeId] = created.map(
      (each) => idOf(each),
    ) as [string, string, string, string, string, string, string];
    const partyPage = itemPageId(partyId);
    const onPartyPage: [string, string, number][] = [
      [newId(), cakeId, 36],
      [newId(), drinksId, 94],
    ];
    await alexDevice.push(
      ...created,
      itemSetParent(drinksId, partyId),
      itemSetParent(cakeId, partyId),
    );
    const cursor = Number((await samDevice.catchUp()).at(-1)?.cursor);
    const spacePages = [`space:${home}:1`, `space:${home}:2`];
    const onSpacePages = [newId(), newId(), newId(), newId()];
    const [groupId, blockId] = [newId(), newId()];

    await runInDurableObject(theHousehold(), async (_, { storage }) => {
      const { sql } = storage;
      sql.exec(`ALTER TABLE items DROP COLUMN position;
        ALTER TABLE items DROP COLUMN position_at;
        ALTER TABLE items DROP COLUMN position_change_id`);
      sql.exec(
        `INSERT INTO pages (id, kind, item_id, width, height, created_by, created_at, seq)
         VALUES (?, 'item', ?, 595, 842, ?, 0, 1)`,
        partyPage,
        partyId,
        memberId,
      );
      for (const [id, itemId, y] of onPartyPage) {
        sql.exec(
          `INSERT INTO stickers (id, page_id, x, y, kind, item_id, placed_at, placed_change_id,
             placed_by, seq)
           VALUES (?, ?, 36, ?, 'task', ?, 0, '', ?, 1)`,
          id,
          partyPage,
          y,
          itemId,
          memberId,
        );
      }
      for (const [index, pageId] of spacePages.entries()) {
        sql.exec(
          `INSERT INTO pages (id, kind, space_id, number, width, height, created_by, created_at,
             seq)
           VALUES (?, 'space', ?, ?, 595, 842, ?, 0, 1)`,
          pageId,
          home,
          index + 1,
          memberId,
        );
      }
      const placed: [string, string, number, number][] = [
        [spacePages[1] ?? "", milkId, 36, 36],
        [spacePages[0] ?? "", plumberId, 36, 94],
        [spacePages[0] ?? "", plantsId, 300, 36],
        [spacePages[0] ?? "", partyId, 36, 36],
      ];
      for (const [index, [pageId, itemId, x, y]] of placed.entries()) {
        sql.exec(
          `INSERT INTO stickers (id, page_id, x, y, kind, item_id, placed_at, placed_change_id,
             placed_by, seq)
           VALUES (?, ?, ?, ?, 'task', ?, 0, '', ?, 1)`,
          onSpacePages[index],
          pageId,
          x,
          y,
          itemId,
          memberId,
        );
      }
      sql.exec(
        `INSERT INTO text_groups (id, page_id, x, y, width, placed_at, placed_change_id, placed_by,
           width_at, width_change_id, created_by, created_at, seq)
         VALUES (?, ?, 36, 400, 200, 0, '', ?, 0, '', ?, 0, 1)`,
        groupId,
        spacePages[0],
        memberId,
        memberId,
      );
      sql.exec(
        `INSERT INTO text_blocks (id, group_id, block_order, order_at, order_change_id, markdown,
           markdown_at, markdown_change_id, created_by, created_at, seq)
         VALUES (?, ?, 'V', 0, '', 'Call before Friday', 0, '', ?, 0, 1)`,
        blockId,
        groupId,
        memberId,
      );
      sql.exec(
        `INSERT INTO strokes (id, page_id, drawn_at, drawn_by, input, tool, colour, size, seq)
         VALUES (?, ?, 0, ?, 'pencil', 'pen', 0, 2, 1)`,
        newId(),
        spacePages[0],
        memberId,
      );
      const lists = householdMigrations.find(
        (migration) =>
          typeof migration === "function" && String(migration).includes("position_change_id"),
      );
      if (typeof lists === "function") lists(sql);
    });

    const rows = await rowsCaughtUpBy(samDevice, cursor);
    const items = itemsIn(await rowsCaughtUpBy(samDevice));
    const listOf = (parentId: string) =>
      items
        .filter((item) => item.parentId === parentId)
        .sort(byPosition)
        .map(({ id }) => id);
    expect(listOf("")).toEqual([partyId, plantsId, plumberId, milkId, unplacedId]);
    expect(listOf(partyId)).toEqual([cakeId, drinksId]);
    expect(deletedIn(rows, RowKind.PAGE).sort()).toEqual(spacePages);
    expect(deletedIn(rows, RowKind.STICKER).sort()).toEqual([...onSpacePages].sort());
    expect(deletedIn(rows, RowKind.TEXT_GROUP)).toEqual([groupId]);
    expect(deletedIn(rows, RowKind.TEXT_BLOCK)).toEqual([blockId]);
    const stickers = (await rowsCaughtUpBy(samDevice)).flatMap(({ row }) =>
      row.case === "sticker" ? [row.value.id] : [],
    );
    expect(stickers.sort()).toEqual(onPartyPage.map(([id]) => id).sort());
    const ink = (await samDevice.catchUpInk(spacePages[0] ?? "")).flatMap(({ rows }) => rows);
    expect(ink.filter(({ row }) => row.case === "stroke")).toEqual([]);
  });
});
