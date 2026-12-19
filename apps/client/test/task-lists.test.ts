import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { itemPageId } from "@foyer/shared";
import {
  BudgetKind,
  ItemKind,
  ItemSchema,
  RepeatFrom,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { CalendarState, SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StickerSchema } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { CompletionSchema } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import { describe, expect, it } from "vitest";
import { localToday } from "../src/page/calendar-date";
import {
  canMoveTo,
  dayList,
  daySpaces,
  doneTasks,
  itemsUnder,
  listedItems,
  openTasksUnder,
  parentsFor,
  shownTree,
  spaceList,
  spaceTree,
  stickerTickedBy,
  tickable,
  tickedSinceShown,
  todayList,
  whoTicked,
  whyItStays,
} from "../src/tasks/task-lists";

const inbox = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a1",
  kind: SpaceKind.INBOX,
});
const home = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a2",
  kind: SpaceKind.SHARED,
});

const mine = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a3",
  kind: SpaceKind.PERSONAL,
});

function task(id: string, spaceId: string, date = "", position = "V") {
  const title = `Task ${id}`;
  return create(ItemSchema, { id, kind: ItemKind.TASK, spaceId, title, date, position });
}

const budget = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a4",
  kind: SpaceKind.BUDGET,
  name: "Budget",
});

function bill(
  id: string,
  date: string,
  { kind = BudgetKind.EXPENSE, paidByHand = true, position = "V" } = {},
) {
  return create(ItemSchema, {
    id,
    kind: ItemKind.BUDGET,
    spaceId: budget.id,
    title: `Bill ${id}`,
    date,
    position,
    repeat: "FREQ=MONTHLY",
    repeatFrom: RepeatFrom.SCHEDULE,
    budgetKind: kind,
    amount: 12000n,
    paidByHand,
  });
}

function onPage(itemId: string) {
  const pageId = itemPageId("019a8f4e-5c00-7000-8000-0000000000c9");
  return create(StickerSchema, { id: `s${itemId}`, pageId, itemId, x: 36, y: 36 });
}

describe("spaceList", () => {
  it("lists a space's tasks by their positions, and those with the same position by id", () => {
    const items = [
      task("a", inbox.id, "", "X"),
      task("b", inbox.id, "", "W"),
      task("d", inbox.id, "", "V"),
      task("c", inbox.id, "", "V"),
    ];

    expect(spaceList(inbox.id, items).map(({ id }) => id)).toEqual(["c", "d", "b", "a"]);
  });

  it("leaves out other spaces' tasks", () => {
    const items = [task("a", inbox.id, "", "W"), task("b", inbox.id), task("c", home.id)];

    expect(spaceList(inbox.id, items).map(({ id }) => id)).toEqual(["b", "a"]);
  });
});

describe("listedItems", () => {
  it("gives the items of the spaces listed, leaving out those of any other space, such as one archived", () => {
    const items = new Map(
      [task("a", inbox.id), task("b", home.id), task("c", mine.id)].map((item) => [item.id, item]),
    );

    expect(listedItems({ items, spaces: [inbox, mine] }).map(({ id }) => id)).toEqual(["a", "c"]);
  });

  it("gives the Budget space's items too, once it has arrived", () => {
    const items = new Map([task("a", inbox.id), bill("b", "2026-11-17")].map((i) => [i.id, i]));

    expect(
      listedItems({ items, spaces: [inbox], budget: { space: budget } }).map(({ id }) => id),
    ).toEqual(["a", "b"]);
    expect(listedItems({ items, spaces: [inbox], budget: null }).map(({ id }) => id)).toEqual([
      "a",
    ]);
  });
});

describe("tickable", () => {
  it("takes a task and a bill paid by hand, and leaves out other items", () => {
    const note = create(ItemSchema, { ...task("c", inbox.id), kind: ItemKind.NOTE });

    expect(tickable(task("a", inbox.id))).toBe(true);
    expect(tickable(bill("b", "2026-11-17"))).toBe(true);
    expect(tickable(bill("d", "2026-11-17", { paidByHand: false }))).toBe(false);
    expect(tickable(note)).toBe(false);
  });
});

describe("daySpaces", () => {
  it("gives the spaces that aren't archived, then the Budget space once it has arrived", () => {
    expect(daySpaces({ spaces: [inbox, home], budget: { space: budget } })).toEqual([
      inbox,
      home,
      budget,
    ]);
    expect(daySpaces({ spaces: [inbox, home], budget: null })).toEqual([inbox, home]);
  });
});

describe("todayList", () => {
  it("lists tasks dated today or earlier, overdue first, each group by space in the order of the cards, then in list order", () => {
    const items = [
      task("a", home.id, "2026-11-17", "W"),
      task("b", inbox.id, "2026-11-17"),
      task("c", home.id, "2026-11-10"),
      task("d", inbox.id, "2026-11-18"),
      task("e", inbox.id),
      task("f", mine.id, "2026-11-16"),
      task("g", mine.id, "2026-11-17"),
      task("h", home.id, "2026-11-17", "V"),
    ];

    const listed = todayList("2026-11-17", [inbox, mine, home], items, new Set());

    expect(listed.map(({ id }) => id)).toEqual(["c", "f", "b", "h", "a", "g"]);
  });

  it("puts the tasks with a time after the overdue ones, earliest first, and before the rest", () => {
    const at = (id: string, spaceId: string, date: string, time: string) =>
      create(ItemSchema, { ...task(id, spaceId, date), time });
    const items = [
      task("a", inbox.id, "2026-11-17"),
      at("b", home.id, "2026-11-17", "19:00"),
      at("c", inbox.id, "2026-11-16", "21:00"),
      at("d", home.id, "2026-11-17", "08:30"),
      at("e", inbox.id, "2026-11-17", "19:00"),
      task("f", home.id, "2026-11-15"),
    ];

    const listed = todayList("2026-11-17", [inbox, home], items, new Set());

    expect(listed.map(({ id }) => id)).toEqual(["c", "f", "d", "e", "b", "a"]);
  });

  it("leaves out tasks that are done", () => {
    const items = [task("a", inbox.id, "2026-11-17"), task("b", inbox.id, "2026-11-16")];

    const listed = todayList("2026-11-17", [inbox], items, new Set(["b"]));

    expect(listed.map(({ id }) => id)).toEqual(["a"]);
  });

  it("leaves out the events under a task, which have dates of their own", () => {
    const event = create(ItemSchema, {
      id: "b",
      kind: ItemKind.EVENT,
      spaceId: inbox.id,
      parentId: "a",
      date: "2026-11-10",
    });
    const items = [task("a", inbox.id, "2026-11-17"), event];

    const listed = todayList("2026-11-17", [inbox], items, new Set());

    expect(listed.map(({ id }) => id)).toEqual(["a"]);
  });
});

describe("dayList", () => {
  it("lists on another day only the open tasks dated that day, those with a time first", () => {
    const at = (id: string, spaceId: string, date: string, time: string) =>
      create(ItemSchema, { ...task(id, spaceId, date), time });
    const items = [
      task("a", home.id, "2026-11-18"),
      at("b", inbox.id, "2026-11-18", "10:00"),
      task("c", inbox.id, "2026-11-16"),
      task("d", inbox.id, "2026-11-17"),
      task("e", inbox.id, "2026-11-18"),
      task("f", home.id, "2026-11-19"),
      task("g", inbox.id, "2026-11-18"),
    ];

    const listed = dayList("2026-11-18", "2026-11-17", [inbox, home], items, new Set(["g"]));

    expect(listed.map(({ id }) => id)).toEqual(["b", "e", "a"]);
  });

  it("lists on today what todayList does, overdue tasks too", () => {
    const items = [task("a", inbox.id, "2026-11-17"), task("b", inbox.id, "2026-11-16")];

    const listed = dayList("2026-11-17", "2026-11-17", [inbox], items, new Set());

    expect(listed.map(({ id }) => id)).toEqual(["b", "a"]);
  });

  it("lists the bills paid by hand due then as tasks, after the Inbox's and before the other spaces', in the order of the Budget space's list", () => {
    const items = [
      task("a", home.id, "2026-11-17"),
      task("b", inbox.id, "2026-11-17"),
      bill("c", "2026-11-17", { kind: BudgetKind.SUBSCRIPTION }),
      bill("d", "2026-11-17", { kind: BudgetKind.DEBT, position: "W" }),
      bill("e", "2026-11-17", { kind: BudgetKind.DEBT, position: "V" }),
      bill("f", "2026-11-18"),
      bill("g", "2026-11-12"),
    ];

    const listed = dayList("2026-11-17", "2026-11-17", [home, budget, inbox], items, new Set());

    expect(listed.map(({ id }) => id)).toEqual(["g", "b", "e", "d", "c", "a"]);
  });

  it("leaves out bills paid automatically, Income, Budgets and bills that are done", () => {
    const items = [
      bill("a", "2026-11-17", { paidByHand: false }),
      bill("b", "2026-11-17", { kind: BudgetKind.INCOME, paidByHand: false }),
      create(ItemSchema, { ...bill("c", ""), budgetKind: BudgetKind.BUDGET, paidByHand: false }),
      bill("d", "2026-11-17"),
      bill("e", "2026-11-17"),
    ];

    const listed = dayList("2026-11-17", "2026-11-17", [budget], items, new Set(["e"]));

    expect(listed.map(({ id }) => id)).toEqual(["d"]);
  });

  it("lists on an earlier day only the tasks dated that day", () => {
    const items = [task("a", inbox.id, "2026-11-15"), task("b", inbox.id, "2026-11-16")];

    const listed = dayList("2026-11-16", "2026-11-17", [inbox], items, new Set());

    expect(listed.map(({ id }) => id)).toEqual(["b"]);
  });
});

describe("tickedSinceShown", () => {
  const ticked = (itemId: string, occurrence: string, doneBy: string) =>
    create(CompletionSchema, { id: `c${itemId}${occurrence}`, itemId, occurrence, doneBy });
  const byId = (...items: ReturnType<typeof task>[]) =>
    new Map(items.map((item) => [item.id, item]));

  it("gives each task shown that has been ticked since, with who ticked it", () => {
    const shown = byId(task("a", inbox.id, "2026-11-17"), task("b", inbox.id, "2026-11-17"));
    const renamed = create(ItemSchema, { ...task("a", inbox.id, "2026-11-17"), title: "Bins" });

    const since = tickedSinceShown(shown, byId(renamed, task("b", inbox.id, "2026-11-17")), [
      ticked("a", "", "sam"),
    ]);

    expect([...since.keys()]).toEqual(["a"]);
    expect(since.get("a")?.item.title).toBe("Bins");
    expect(since.get("a")?.doneBy).toBe("sam");
  });

  it("gives a repeating task on the date it was shown at, though ticking moved it on", () => {
    const shownAt = create(ItemSchema, {
      ...task("a", inbox.id, "2026-11-17"),
      repeat: "FREQ=WEEKLY;BYDAY=TU",
    });
    const movedOn = create(ItemSchema, { ...shownAt, date: "2026-11-24" });

    const since = tickedSinceShown(byId(shownAt), byId(movedOn), [
      ticked("a", "2026-11-17", "alex"),
    ]);

    expect(since.get("a")?.item.date).toBe("2026-11-17");
    expect(since.get("a")?.doneBy).toBe("alex");
  });

  it("leaves out a repeating task ticked for another occurrence than the one shown", () => {
    const shownAt = create(ItemSchema, {
      ...task("a", inbox.id, "2026-11-17"),
      repeat: "FREQ=WEEKLY;BYDAY=TU",
    });

    const since = tickedSinceShown(byId(shownAt), byId(shownAt), [
      ticked("a", "2026-11-10", "alex"),
    ]);

    expect(since.size).toBe(0);
  });

  it("gives a bill paid by hand on the due date it was shown at, though ticking moved it on", () => {
    const shownAt = bill("a", "2026-11-17");
    const movedOn = create(ItemSchema, { ...shownAt, date: "2026-12-17" });

    const since = tickedSinceShown(byId(shownAt), byId(movedOn), [
      ticked("a", "2026-11-17", "alex"),
    ]);

    expect(since.get("a")?.item.date).toBe("2026-11-17");
  });

  it("leaves out tasks gone since, or turned into another kind", () => {
    const shown = byId(task("a", inbox.id, "2026-11-17"), task("b", inbox.id, "2026-11-17"));
    const note = create(ItemSchema, { ...task("b", inbox.id), kind: ItemKind.NOTE });

    const since = tickedSinceShown(shown, byId(note), [
      ticked("a", "", "sam"),
      ticked("b", "", "sam"),
    ]);

    expect(since.size).toBe(0);
  });
});

describe("whoTicked", () => {
  it("gives each done task the member who ticked its current occurrence", () => {
    const repeating = create(ItemSchema, {
      ...task("b", inbox.id, "2026-11-24"),
      repeat: "FREQ=WEEKLY;BYDAY=TU",
    });
    const items = new Map(
      [task("a", inbox.id), repeating, task("c", inbox.id)].map((item) => [item.id, item]),
    );
    const ticked = (itemId: string, occurrence: string, doneBy: string) =>
      create(CompletionSchema, { id: `c${itemId}${occurrence}`, itemId, occurrence, doneBy });

    const by = whoTicked(items, [
      ticked("a", "", "sam"),
      ticked("b", "2026-11-17", "alex"),
      ticked("b", "2026-11-24", "sam"),
    ]);

    expect(by).toEqual(
      new Map([
        ["a", "sam"],
        ["b", "sam"],
      ]),
    );
  });

  it("gives a bill paid by hand the member who ticked its current due date, as a repeating task", () => {
    const items = new Map([bill("a", "2026-12-17"), bill("b", "2026-11-17")].map((i) => [i.id, i]));
    const ticked = (itemId: string, occurrence: string, doneBy: string) =>
      create(CompletionSchema, { id: `c${itemId}${occurrence}`, itemId, occurrence, doneBy });

    const by = whoTicked(items, [
      ticked("a", "2026-11-17", "alex"),
      ticked("b", "2026-11-17", "sam"),
    ]);

    expect(by).toEqual(new Map([["b", "sam"]]));
  });
});

describe("doneTasks", () => {
  const completion = (itemId: string, occurrence = "") =>
    create(CompletionSchema, { id: `c${itemId}${occurrence}`, itemId, occurrence });
  const tasks = (...items: ReturnType<typeof task>[]) =>
    new Map(items.map((item) => [item.id, item]));

  it("counts a task that doesn't repeat as done when it has a completion", () => {
    const items = tasks(task("a", inbox.id), task("b", inbox.id), task("c", inbox.id));

    const done = doneTasks(items, [completion("a"), completion("a"), completion("b")]);

    expect(done).toEqual(new Set(["a", "b"]));
  });

  it("counts a repeating task as done only when its current occurrence has a completion", () => {
    const repeating = (id: string, date: string) =>
      create(ItemSchema, { ...task(id, inbox.id, date), repeat: "FREQ=WEEKLY;BYDAY=TU" });
    const items = tasks(repeating("a", "2026-11-24"), repeating("b", "2026-11-17"));

    const done = doneTasks(items, [
      completion("a", "2026-11-17"),
      completion("a"),
      completion("b", "2026-11-17"),
    ]);

    expect(done).toEqual(new Set(["b"]));
  });

  it("counts a task that stopped repeating as open, whatever occurrences were ticked", () => {
    const items = tasks(task("a", inbox.id, "2026-11-24"));

    expect(doneTasks(items, [completion("a", "2026-11-17")])).toEqual(new Set());
  });

  it("leaves out completions of tasks the device doesn't hold", () => {
    expect(doneTasks(tasks(), [completion("a")])).toEqual(new Set());
  });

  it("leaves out the completions a task kept when it was turned into a note or an event", () => {
    const note = create(ItemSchema, { ...task("a", inbox.id), kind: ItemKind.NOTE });
    const event = create(ItemSchema, { ...task("b", inbox.id), kind: ItemKind.EVENT });

    expect(doneTasks(tasks(note, event), [completion("a"), completion("b")])).toEqual(new Set());
  });
});

describe("stickerTickedBy", () => {
  const completion = (itemId: string, occurrence = "", doneBy = "alex") =>
    create(CompletionSchema, { id: `c${itemId}${occurrence}`, itemId, occurrence, doneBy });
  const onDay = (itemId: string, occurrence: string) =>
    create(StickerSchema, {
      id: `s${itemId}${occurrence}`,
      pageId: `day:${occurrence}`,
      itemId,
      occurrence,
    });
  const bins = create(ItemSchema, {
    ...task("a", inbox.id, "2026-11-24"),
    repeat: "FREQ=WEEKLY;BYDAY=TU",
  });

  it("gives who ticked a repeating task on a sticker's day, and nobody on its next date", () => {
    const completions = [completion("a", "2026-11-17")];

    expect(stickerTickedBy(onDay("a", "2026-11-17"), bins, completions)).toBe("alex");
    expect(stickerTickedBy(onDay("a", "2026-11-24"), bins, completions)).toBeNull();
  });

  it("gives who ticked a repeating task's next date for its sticker on a page that isn't the calendar's", () => {
    const sticker = onPage("a");

    expect(stickerTickedBy(sticker, bins, [completion("a", "2026-11-17")])).toBeNull();
    expect(stickerTickedBy(sticker, bins, [completion("a", "2026-11-24")])).toBe("alex");
  });

  it("gives who ticked a task that doesn't repeat for every sticker of it", () => {
    const once = task("b", inbox.id, "2026-11-20");

    const bySam = [completion("b", "", "sam")];

    expect(stickerTickedBy(onDay("b", "2026-11-20"), once, bySam)).toBe("sam");
    expect(stickerTickedBy(onPage("b"), once, bySam)).toBe("sam");
    expect(stickerTickedBy(onDay("b", "2026-11-20"), once, [])).toBeNull();
  });

  it("gives nobody when the member can't see a sticker's item, or it isn't a task", () => {
    const event = create(ItemSchema, { id: "e", kind: ItemKind.EVENT, title: "Dinner" });

    expect(
      stickerTickedBy(onDay("a", "2026-11-17"), undefined, [completion("a", "2026-11-17")]),
    ).toBeNull();
    expect(stickerTickedBy(onDay("e", "2026-11-20"), event, [completion("e")])).toBeNull();
  });
});

describe("spaceTree", () => {
  const under = (id: string, parentId: string, position = "V") =>
    create(ItemSchema, { ...task(id, inbox.id, "", position), parentId });

  it("lists each task's children after it, in their list order", () => {
    const items = [
      task("a", inbox.id, "", "V"),
      task("b", inbox.id, "", "W"),
      under("c", "a", "X"),
      under("d", "a", "V"),
      under("e", "d"),
    ];

    const tree = spaceTree(inbox.id, items);

    expect(tree.map(({ item, depth }) => [item.id, depth])).toEqual([
      ["a", 0],
      ["d", 1],
      ["e", 2],
      ["c", 1],
      ["b", 0],
    ]);
    expect(spaceList(inbox.id, items).map(({ id }) => id)).toEqual(["a", "d", "e", "c", "b"]);
  });

  it("lists the events under a task among its children, and leaves out events at the top", () => {
    const event = (id: string, parentId = "", position = "V") =>
      create(ItemSchema, {
        id,
        kind: ItemKind.EVENT,
        spaceId: inbox.id,
        title: `Event ${id}`,
        parentId,
        position,
      });
    const items = [task("a", inbox.id), under("b", "a", "W"), event("c", "a"), event("d")];

    expect(spaceTree(inbox.id, items).map(({ item, depth }) => [item.id, depth])).toEqual([
      ["a", 0],
      ["c", 1],
      ["b", 1],
    ]);
  });

  const note = (id: string, parentId = "", position = "V") =>
    create(ItemSchema, { id, kind: ItemKind.NOTE, spaceId: inbox.id, parentId, position });

  it("lists the notes under a task, and what's under them", () => {
    const items = [task("a", inbox.id), note("b", "a"), under("c", "b"), note("d", "a", "W")];

    expect(spaceTree(inbox.id, items).map(({ item, depth }) => [item.id, depth])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 2],
      ["d", 1],
    ]);
  });

  it("lists a note at the top holding tasks at its own position, with everything under it", () => {
    const event = create(ItemSchema, {
      id: "e",
      kind: ItemKind.EVENT,
      spaceId: inbox.id,
      parentId: "n",
      position: "X",
    });
    const items = [
      task("a", inbox.id, "", "V"),
      note("n", "", "W"),
      under("c", "n", "Y"),
      under("d", "n", "W"),
      event,
      task("b", inbox.id, "", "X"),
    ];

    expect(spaceTree(inbox.id, items).map(({ item, depth }) => [item.id, depth])).toEqual([
      ["a", 0],
      ["n", 0],
      ["d", 1],
      ["e", 1],
      ["c", 1],
      ["b", 0],
    ]);
  });

  it("lists a note at the top holding a task only through another note, with that note", () => {
    const items = [note("n"), note("m", "n"), under("t", "m")];

    expect(spaceTree(inbox.id, items).map(({ item, depth }) => [item.id, depth])).toEqual([
      ["n", 0],
      ["m", 1],
      ["t", 2],
    ]);
  });

  it("leaves out a note at the top holding no tasks, and events at the top", () => {
    const event = (id: string, parentId = "") =>
      create(ItemSchema, { id, kind: ItemKind.EVENT, spaceId: inbox.id, parentId, position: "V" });
    const items = [task("a", inbox.id), note("n"), event("e", "n"), note("m", "n"), event("f")];

    expect(spaceTree(inbox.id, items).map(({ item, depth }) => [item.id, depth])).toEqual([
      ["a", 0],
    ]);
  });

  it("lists a task whose parent isn't in the space at the top", () => {
    const items = [under("a", "z")];

    expect(spaceTree(inbox.id, items)).toEqual([{ item: items[0], depth: 0 }]);
  });
});

describe("shownTree", () => {
  const at = (id: string, depth: number) => ({ item: task(id, inbox.id), depth });
  const tree = [at("a", 0), at("b", 1), at("c", 2), at("d", 1), at("e", 0)];
  const rows = (folded: string[]) =>
    shownTree(tree, new Set(folded)).map(({ item, depth, under }) => [item.id, depth, under]);

  it("counts the items right under each item", () => {
    expect(rows([])).toEqual([
      ["a", 0, 2],
      ["b", 1, 1],
      ["c", 2, 0],
      ["d", 1, 0],
      ["e", 0, 0],
    ]);
  });

  it("leaves out everything under a folded item, however deep, and keeps what follows", () => {
    expect(rows(["a"])).toEqual([
      ["a", 0, 2],
      ["e", 0, 0],
    ]);
    expect(rows(["b"])).toEqual([
      ["a", 0, 2],
      ["b", 1, 1],
      ["d", 1, 0],
      ["e", 0, 0],
    ]);
  });
});

describe("itemsUnder and openTasksUnder", () => {
  const under = (id: string, parentId: string) =>
    create(ItemSchema, { ...task(id, inbox.id), parentId });
  const items = new Map(
    [
      task("a", inbox.id),
      under("b", "a"),
      under("c", "b"),
      under("d", "a"),
      task("e", inbox.id),
    ].map((item) => [item.id, item]),
  );

  it("finds the items under an item, at any depth", () => {
    expect(itemsUnder("a", items.values()).sort()).toEqual(["b", "c", "d"]);
    expect(itemsUnder("b", items.values())).toEqual(["c"]);
    expect(itemsUnder("e", items.values())).toEqual([]);
  });

  it("finds the tasks under an item that aren't done", () => {
    expect(
      openTasksUnder("a", items, new Set(["c"]))
        .map(({ id }) => id)
        .sort(),
    ).toEqual(["b", "d"]);
  });
});

describe("canMoveTo", () => {
  const space = (id: string, calendarState: CalendarState) =>
    create(SpaceSchema, { id, kind: SpaceKind.SHARED, calendarState });
  const garden = space("019a8f4e-5c00-7000-8000-0000000000a3", CalendarState.SYNCING);
  const trips = space("019a8f4e-5c00-7000-8000-0000000000a4", CalendarState.PAUSED);
  const notes = space("019a8f4e-5c00-7000-8000-0000000000a5", CalendarState.NONE);
  const kitchen = space("019a8f4e-5c00-7000-8000-0000000000a6", CalendarState.SYNCING);
  const spaces = [garden, trips, notes, kitchen];
  const item = (id: string, parentId: string, kind = ItemKind.TASK, seriesId = "") =>
    create(ItemSchema, { id, kind, spaceId: garden.id, title: id, parentId, seriesId });
  const tree = (...items: ReturnType<typeof item>[]) =>
    new Map(items.map((found) => [found.id, found]));

  it("lets a task holding an event at any depth move only into a space with a Google calendar", () => {
    const items = tree(item("a", ""), item("b", "a"), item("c", "b", ItemKind.EVENT));
    const a = items.get("a") ?? item("a", "");

    expect(canMoveTo(a, kitchen.id, items, spaces)).toBe(true);
    expect(canMoveTo(a, trips.id, items, spaces)).toBe(true);
    expect(canMoveTo(a, notes.id, items, spaces)).toBe(false);
    expect(canMoveTo(a, inbox.id, items, spaces)).toBe(false);
  });

  it("lets a task holding no event move into any space", () => {
    const items = tree(item("a", ""), item("b", "a"));
    const a = items.get("a") ?? item("a", "");

    expect(canMoveTo(a, notes.id, items, spaces)).toBe(true);
    expect(canMoveTo(a, inbox.id, items, spaces)).toBe(true);
  });

  it("keeps a task holding an occurrence of a repeating event in its own space", () => {
    const items = tree(item("a", ""), item("b", "a", ItemKind.EVENT, "series"));
    const a = items.get("a") ?? item("a", "");

    expect(canMoveTo(a, garden.id, items, spaces)).toBe(true);
    expect(canMoveTo(a, trips.id, items, spaces)).toBe(false);
  });

  it("lets an event move only into a space with a Google calendar", () => {
    const event = item("e", "", ItemKind.EVENT);
    const items = tree(event);

    expect(canMoveTo(event, trips.id, items, spaces)).toBe(true);
    expect(canMoveTo(event, notes.id, items, spaces)).toBe(false);
  });
});

describe("whyItStays", () => {
  const space = (id: string, name: string, kind: SpaceKind, calendarState: CalendarState) =>
    create(SpaceSchema, { id, name, kind, calendarState });
  const inbox = space(
    "019a8f4e-5c00-7000-8000-0000000000a0",
    "",
    SpaceKind.INBOX,
    CalendarState.NONE,
  );
  const home = space(
    "019a8f4e-5c00-7000-8000-0000000000a1",
    "Home",
    SpaceKind.SHARED,
    CalendarState.SYNCING,
  );
  const notes = space(
    "019a8f4e-5c00-7000-8000-0000000000a2",
    "Notes",
    SpaceKind.SHARED,
    CalendarState.NONE,
  );
  const spaces = [inbox, home, notes];
  const item = (id: string, parentId: string, kind = ItemKind.TASK, seriesId = "") =>
    create(ItemSchema, { id, kind, spaceId: home.id, title: id, parentId, seriesId });
  const tree = (...items: ReturnType<typeof item>[]) =>
    new Map(items.map((each) => [each.id, each]));

  it("says nothing when an item can move", () => {
    const task = item("a", "");

    expect(whyItStays(task, notes.id, tree(task), spaces)).toBe(null);
    expect(whyItStays(task, home.id, tree(task), spaces)).toBe(null);
  });

  it("names the space without a Google calendar that an event, or a task holding one, can't go in", () => {
    const items = tree(item("a", ""), item("b", "a", ItemKind.EVENT));
    const a = items.get("a") ?? item("a", "");

    expect(whyItStays(a, notes.id, items, spaces)).toBe(
      "Events go in spaces with a Google calendar, and Notes has none.",
    );
    expect(whyItStays(a, inbox.id, items, spaces)).toBe(
      "Events go in spaces with a Google calendar, and the Inbox has none.",
    );
  });

  it("says a repeating event moves with its series", () => {
    const visit = item("v", "", ItemKind.EVENT, "series");

    expect(whyItStays(visit, notes.id, tree(visit), spaces)).toBe(
      "A repeating event moves with its series, in Google Calendar.",
    );
  });
});

describe("parentsFor", () => {
  const space = (id: string, calendarState: CalendarState) =>
    create(SpaceSchema, { id, kind: SpaceKind.SHARED, calendarState });
  const garden = space("019a8f4e-5c00-7000-8000-0000000000b1", CalendarState.SYNCING);
  const notes = space("019a8f4e-5c00-7000-8000-0000000000b2", CalendarState.NONE);
  const archived = space("019a8f4e-5c00-7000-8000-0000000000b3", CalendarState.SYNCING);
  const spaces = [garden, notes];
  const now = Date.parse("2026-12-19T12:00:00Z");
  const hour = 3_600_000;
  const item = (
    id: string,
    { kind = ItemKind.TASK, title = `Party ${id}`, parentId = "", spaceId = garden.id } = {},
  ) => create(ItemSchema, { id, kind, spaceId, title, parentId });
  const event = (id: string, startsIn: number, title = `Party ${id}`) =>
    create(ItemSchema, {
      id,
      kind: ItemKind.EVENT,
      spaceId: garden.id,
      title,
      startsAt: timestampFromMs(now + startsIn * hour),
      endsAt: timestampFromMs(now + (startsIn + 2) * hour),
    });
  const allDay = (id: string, startsOn: string, endsOn: string) =>
    create(ItemSchema, {
      id,
      kind: ItemKind.EVENT,
      spaceId: garden.id,
      title: `Party ${id}`,
      startsOn,
      endsOn,
    });
  const known = (...items: ReturnType<typeof item>[]) => ({
    items: new Map(items.map((each) => [each.id, each])),
    spaces,
  });
  const anywhere = () => true;
  const ids = (found: { id: string }[]) => found.map(({ id }) => id);

  it("offers the tasks, notes and events whose names hold the search, ignoring case", () => {
    const moving = item("m", { title: "Wine" });
    const household = known(
      moving,
      item("t"),
      item("n", { kind: ItemKind.NOTE }),
      event("e", 24),
      item("x", { title: "Groceries" }),
    );

    expect(ids(parentsFor(moving, "  PARTY ", household, anywhere, now))).toEqual(["t", "n", "e"]);
  });

  it("offers nothing until something is searched for", () => {
    const moving = item("m", { title: "Wine" });

    expect(parentsFor(moving, " ", known(moving, item("t")), anywhere, now)).toEqual([]);
  });

  it("leaves out the item, its parent, the items under it, and the Budget's items", () => {
    const moving = item("m", { parentId: "p" });
    const household = known(
      item("p"),
      moving,
      item("c", { parentId: "m" }),
      item("g", { parentId: "c" }),
      create(ItemSchema, { id: "b", kind: ItemKind.BUDGET, spaceId: budget.id, title: "Party" }),
      item("o"),
    );

    expect(
      ids(
        parentsFor(moving, "Party", { ...household, spaces: [...spaces, budget] }, anywhere, now),
      ),
    ).toEqual(["o"]);
  });

  it("leaves out the items of spaces not given, such as one archived, and of those it can't go in", () => {
    const moving = item("m", { title: "Wine" });
    const household = known(
      moving,
      item("a", { spaceId: archived.id }),
      item("n", { spaceId: notes.id }),
      item("g"),
    );

    expect(ids(parentsFor(moving, "Party", household, (id) => id !== notes.id, now))).toEqual([
      "g",
    ]);
  });

  it("lists events after tasks and notes: those not over soonest first, then those over latest first", () => {
    const moving = item("m", { title: "Wine" });
    const household = known(
      moving,
      event("lastWeek", -168),
      event("nextWeek", 168),
      event("yesterday", -24),
      event("now", -1),
      allDay("tomorrow", "2026-12-21", "2026-12-21"),
      item("t"),
      event("tonight", 6),
    );

    expect(ids(parentsFor(moving, "Party", household, anywhere, now, 10))).toEqual([
      "t",
      "now",
      "tonight",
      "tomorrow",
      "nextWeek",
      "yesterday",
      "lastWeek",
    ]);
  });

  it("counts an all-day event as not over until its last day ends", () => {
    const moving = item("m", { title: "Wine" });
    const today = localToday(new Date(now));
    const household = known(moving, event("tonight", 6), allDay("today", today, today));

    expect(ids(parentsFor(moving, "Party", household, anywhere, now))).toEqual([
      "today",
      "tonight",
    ]);
  });

  it("offers at most the number asked for, tasks and notes first", () => {
    const moving = item("m", { title: "Wine" });
    const household = known(
      moving,
      ...[1, 2, 3, 4].map((day) => event(`e${day}`, day * 24, "Choir")),
      item("t", { title: "Choir practice" }),
    );

    expect(ids(parentsFor(moving, "choir", household, anywhere, now, 3))).toEqual([
      "t",
      "e1",
      "e2",
    ]);
  });
});
