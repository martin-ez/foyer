import { reset } from "cloudflare:test";
import { RepeatFrom as NewRepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind as NewSpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { ItemKind, RepeatFrom } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  idOf,
  itemCreate,
  itemSetKind,
  itemSetParent,
  itemSetPosition,
  itemSetRepeat,
  itemSetTime,
  listLineCreate,
  spaceCreate,
  spaceSetArchived,
  spaceSetColour,
  spaceSetShowDone,
  taskTick,
} from "../sync-device";
import { change, convert, make, makeSpace, moveIn, moveOut, openNewApp, spaceOfKind } from "./home";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-11-21T12:00:00Z") });
});

afterEach(async () => {
  moveOut();
  vi.useRealTimers();
  await reset();
});

describe("converting spaces", () => {
  it("keeps every space with its id, name, colour and settings, for the people who saw it", async () => {
    const alex = await moveIn("member@example.com");
    const sam = await moveIn("housemate@example.com");
    const garden = await makeSpace(alex, "Garden");
    const study = await make(alex, spaceCreate({ name: "Study", kind: SpaceKind.PERSONAL }));
    const old = await makeSpace(alex, "Old flat");
    await change(alex, spaceSetColour(garden, "teal"), spaceSetShowDone(garden, false));
    await change(alex, spaceSetArchived(old, true));
    const inbox = await spaceOfKind(alex, SpaceKind.INBOX);
    const budget = await spaceOfKind(alex, SpaceKind.BUDGET);

    expect(await convert()).toEqual([]);

    const [alexs, sams] = [await openNewApp(alex), await openNewApp(sam)];
    expect(alexs.items.get(garden)).toMatchObject({
      title: "Garden",
      parentId: "",
      space: {
        ...{ kind: NewSpaceKind.ORDINARY, shared: true, ownerId: alex.memberId, colour: "teal" },
        ...{ archived: false, showDone: false },
      },
    });
    expect(alexs.items.get(study)?.space).toMatchObject({ shared: false, ownerId: alex.memberId });
    expect(alexs.items.get(old)?.space?.archived).toBe(true);
    expect(alexs.space(NewSpaceKind.INBOX)).toBe(inbox);
    expect(alexs.space(NewSpaceKind.BUDGET)).toBe(budget);
    expect(sams.has(garden)).toBe(true);
    expect(sams.has(study)).toBe(false);
    expect(sams.has(inbox)).toBe(false);
  });

  it("puts each person's spaces in the order today's menu has them, and gives each a colour", async () => {
    const alex = await moveIn("member@example.com");
    const sam = await moveIn("housemate@example.com");
    const garden = await makeSpace(alex, "Garden");
    const alexsOwn = await spaceOfKind(alex, SpaceKind.PERSONAL);
    const samsOwn = await spaceOfKind(sam, SpaceKind.PERSONAL);
    const study = await make(alex, spaceCreate({ name: "Study", kind: SpaceKind.PERSONAL }));
    const kitchen = await makeSpace(alex, "Kitchen");

    expect(await convert()).toEqual([]);

    const orderOf = async (person: typeof alex) => {
      const { spacePositions, members } = await openNewApp(person);
      expect(new Set([...members.values()].map(({ colour }) => colour)).size).toBe(2);
      return [...spacePositions.values()]
        .sort((a, b) => (a.position < b.position ? -1 : 1))
        .map(({ spaceId }) => spaceId);
    };
    expect(await orderOf(alex)).toEqual([alexsOwn, study, garden, kitchen]);
    expect(await orderOf(sam)).toEqual([samsOwn, garden, kitchen]);
  });
});

describe("converting tasks and lists", () => {
  it("keeps tasks, subtasks, headings and lists in the order they were in", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const heading = listLineCreate({ spaceId: garden, position: "A", markdown: "## Spring" });
    const planting = itemCreate({ spaceId: garden, title: "Plant tomatoes" });
    const bullet = listLineCreate({ spaceId: garden, position: "X", markdown: "- **Basil** \\*" });
    const [headingId, taskId, bulletId] = [idOf(heading), idOf(planting), idOf(bullet)];
    await change(alex, heading, planting, bullet, itemSetPosition(taskId, "M"));
    const subtask = await make(alex, itemCreate({ spaceId: garden, title: "Buy compost" }));
    await change(alex, itemSetParent(subtask, taskId), itemSetPosition(subtask, "C"));
    const inside = await make(
      alex,
      listLineCreate({ spaceId: garden, parentId: taskId, position: "B", markdown: "1. First" }),
    );

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.rowsOf(garden)).toEqual([headingId, taskId, bulletId]);
    expect(device.rowsOf(taskId)).toEqual([inside, subtask]);
    expect(device.lines.get(headingId)).toMatchObject({
      kind: LineKind.SMALL_HEADING,
      text: "Spring",
    });
    expect(device.lines.get(bulletId)).toMatchObject({
      kind: LineKind.BULLET,
      text: "**Basil** \\*",
    });
    expect(device.lines.get(inside)?.kind).toBe(LineKind.NUMBER);
    expect(device.items.get(taskId)).toMatchObject({ title: "Plant tomatoes", task: true });
  });

  it("keeps dates, times, repeats and ticks, so the same tasks are due and done", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const dated = await make(alex, itemCreate({ spaceId: garden, date: "2026-12-01" }));
    await change(alex, itemSetTime(dated, "19:00"));
    const bins = await make(alex, itemCreate({ spaceId: garden, date: "2026-11-17" }));
    await change(alex, itemSetRepeat(bins, "FREQ=WEEKLY;BYDAY=TU"));
    const sack = await make(alex, itemCreate({ spaceId: garden, title: "Tie the sack" }));
    await change(alex, itemSetParent(sack, bins));
    await change(
      alex,
      taskTick({ itemId: bins, occurrence: "2026-11-17", nextDate: "2026-11-24" }),
    );
    await change(alex, taskTick({ itemId: sack }));
    const plants = await make(alex, itemCreate({ spaceId: garden, date: "2026-11-20" }));
    await change(alex, itemSetRepeat(plants, "FREQ=DAILY;INTERVAL=3", RepeatFrom.COMPLETION));
    const done = await make(alex, itemCreate({ spaceId: garden, title: "Sweep" }));
    await change(alex, taskTick({ itemId: done }));

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.items.get(dated)?.when).toMatchObject({
      ...{ starts: "2026-12-01T19:00", ends: "", timeZone: "" },
    });
    expect(device.items.get(bins)).toMatchObject({
      when: { starts: "2026-11-24" },
      repeat: "FREQ=WEEKLY;BYDAY=TU",
      repeatFrom: NewRepeatFrom.SCHEDULE,
    });
    expect(device.items.get(plants)?.repeatFrom).toBe(NewRepeatFrom.TICK);
    const ticked = [...device.ticks.values()].map(({ itemId, occurrence }) => [itemId, occurrence]);
    expect(ticked).toHaveLength(3);
    expect(ticked).toContainEqual([bins, "2026-11-17"]);
    expect(ticked).toContainEqual([sack, "2026-11-24"]);
    expect(ticked).toContainEqual([done, ""]);
  });

  it("still brings a repeating task's date back when its tick is taken away", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const bins = await make(alex, itemCreate({ spaceId: garden, date: "2026-11-17" }));
    await change(alex, itemSetRepeat(bins, "FREQ=WEEKLY;BYDAY=TU"));
    await change(
      alex,
      taskTick({ itemId: bins, occurrence: "2026-11-17", nextDate: "2026-11-24" }),
    );

    await convert();

    const device = await openNewApp(alex);
    const untick = { itemId: bins, occurrence: "2026-11-17" };
    expect(await device.make({ case: "itemUntick", value: untick })).toEqual([null]);
    await device.sync();
    expect(device.items.get(bins)?.when?.starts).toBe("2026-11-17");
  });

  it("keeps the ticks of a task that became a note, without making it a task", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const id = await make(alex, itemCreate({ spaceId: garden, title: "Ideas" }));
    await change(alex, taskTick({ itemId: id }), itemSetKind(id, ItemKind.NOTE));

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.items.get(id)?.task).toBe(false);
    expect([...device.ticks.values()].map(({ itemId }) => itemId)).toEqual([id]);
  });
});
