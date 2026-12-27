import { create } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import {
  type ChangeValue,
  change,
  changeAmount,
  changeHabitColour,
  changeTick,
  deleteHabit,
  hasOnlyWhatTheyGave,
  newId,
  type Things,
  takesBack,
} from "@foyer/shared";
import {
  BudgetItemSchema,
  BudgetKind,
  type DebtStatement,
  DebtStatementSchema,
} from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  HabitSchema,
  type Item,
  ItemSchema,
  type Occurrence,
  OccurrenceSchema,
  RepeatFrom,
  type Tick,
  TickSchema,
  WhenSchema,
} from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { type Line, LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { describe, expect, it } from "vitest";

const [home, id, other] = [newId(), newId(), newId()];
const today = "2026-12-22";
const when = create(WhenSchema, { starts: today });

const item = (values: Partial<Item> = {}) =>
  Object.assign(create(ItemSchema, { id, parentId: home, position: "B", title: "Goose" }), values);
const line = (values: Partial<Line> = {}) =>
  Object.assign(
    create(LineSchema, { id, parentId: home, position: "B", kind: LineKind.TEXT, text: "Goose" }),
    values,
  );

const statement = (values: Partial<DebtStatement> = {}) =>
  Object.assign(
    create(DebtStatementSchema, { id: other, itemId: id, on: today, balance: 4_000_00n }),
    values,
  );

const tick = (tickId = other) => create(TickSchema, { id: tickId, itemId: id });
const moved = { itemId: id, occurrence: today, when: { starts: "2026-12-30" } };

function things(
  rows: (Item | Line)[],
  occurrences: Occurrence[] = [],
  statements: DebtStatement[] = [],
  ticks: Tick[] = [],
): Things {
  const items = rows.filter((row): row is Item => "title" in row);
  const lines = rows.filter((row): row is Line => "text" in row);
  return {
    item: new Map(items.map((row) => [row.id, row])),
    line: new Map(lines.map((row) => [row.id, row])),
    tick: new Map(ticks.map((row) => [row.id, row])),
    occurrence: new Map(occurrences.map((row) => [row.occurrence, row])),
    debtStatement: new Map(statements.map((row) => [row.id, row])),
  };
}

const back = (before: Things, after: Things, ...changes: ChangeValue[]) =>
  takesBack(before, after, changes, today);

describe("taking back what someone did", () => {
  it("brings back what they deleted", () => {
    const deleted = change({ case: "delete", value: { id } });
    expect(back(things([line()]), things([]), deleted).changes).toMatchObject([
      { case: "restore", value: { id } },
    ]);
  });

  it("deletes what they added, once for something with more in it", () => {
    const inside = line({ id: other, parentId: id });
    const { changes } = back(
      things([]),
      things([item(), inside]),
      change({ case: "itemCreate", value: { itemId: id, parentId: home } }),
      change({ case: "lineCreate", value: { lineId: other, parentId: id } }),
    );
    expect(changes).toMatchObject([{ case: "delete", value: { id } }]);
  });

  it("puts something back where it was", () => {
    const moved = change({ case: "move", value: { id, parentId: other, position: "C" } });
    const { changes } = back(
      things([line()]),
      things([line({ parentId: other, position: "C" })]),
      moved,
    );
    expect(changes).toMatchObject([{ case: "move", value: { id, parentId: home, position: "B" } }]);
  });

  it("makes an item the text it was, without what they gave it", () => {
    const { changes } = back(
      things([line({ kind: LineKind.BULLET })]),
      things([item({ task: true, when })]),
      change({ case: "lineTurnIntoItem", value: { lineId: id, title: "Goose", task: true } }),
    );
    expect(changes.map((each) => each.case)).toEqual([
      "itemSetTask",
      "itemSetWhen",
      "itemTurnIntoText",
      "lineSetKind",
    ]);
  });

  it("makes text the item it was", () => {
    const { changes } = back(
      things([item({ task: true })]),
      things([line()]),
      change({ case: "itemTurnIntoText", value: { itemId: id } }),
    );
    expect(changes).toMatchObject([
      { case: "lineTurnIntoItem", value: { lineId: id, title: "Goose", task: true } },
    ]);
  });

  it("makes text the item it was before it brings back what was in it", () => {
    const inside = line({ id: other, parentId: id });
    const deleted = change({ case: "delete", value: { id: other } });
    const turned = change({ case: "itemTurnIntoText", value: { itemId: id } });

    const { changes } = back(things([item(), inside]), things([line()]), deleted, turned);

    expect(changes).toMatchObject([
      { case: "lineTurnIntoItem", value: { lineId: id, title: "Goose" } },
      { case: "restore", value: { id: other } },
    ]);
  });

  it("puts back a date with how it repeated, and an icon", () => {
    const { changes } = back(
      things([item({ when, repeat: "FREQ=WEEKLY", icon: "wine" })]),
      things([item()]),
      change({ case: "itemSetWhen", value: { itemId: id } }),
    );
    expect(changes).toMatchObject([
      { case: "itemSetWhen", value: { when: { starts: today } } },
      { case: "itemSetRepeat", value: { repeat: "FREQ=WEEKLY" } },
      { case: "itemSetIcon", value: { icon: "wine" } },
    ]);
  });

  it("unticks what they ticked, though its date moved with the tick", () => {
    const ticked = changeTick(id, today, true, today);
    const later = item({ task: true, when: create(WhenSchema, { starts: "2026-12-29" }) });
    const { changes } = back(things([item({ task: true, when })]), things([later]), ticked);
    expect(changes).toMatchObject([
      { case: "itemUntick", value: { itemId: id, occurrence: today } },
    ]);
  });

  it("puts back one date of something that repeats", () => {
    const [was, occurrence] = [create(WhenSchema, { starts: "2026-12-23" }), today];
    const before = create(OccurrenceSchema, { itemId: id, occurrence, when: was });
    const skips = change({
      case: "occurrenceSet",
      value: { itemId: id, occurrence, skipped: true },
    });
    const undone = (rows: Occurrence[]) =>
      back(things([item()], rows), things([item()]), skips).changes;
    expect(undone([before])).toMatchObject([
      { case: "occurrenceSet", value: { occurrence, when: { starts: "2026-12-23" } } },
    ]);
    expect(undone([])).toMatchObject([
      { case: "occurrenceSet", value: { occurrence, skipped: false } },
    ]);
  });
});

describe("taking back a date that became an item of its own", () => {
  it("deletes the item, and gives its series the date again", () => {
    const series = "0199c000-0000-7000-8000-00000000aaaa";
    const value = { itemId: id, parentId: home, seriesId: series, occurrence: today };
    const { changes } = back(
      things([item({ id: series })]),
      things([item({ id: series }), item()]),
      change({ case: "itemCreate", value }),
    );
    expect(changes).toMatchObject([
      { case: "delete", value: { id } },
      { case: "occurrenceSet", value: { itemId: series, occurrence: today, skipped: false } },
    ]);
  });

  it("isn't as they left it once someone gives its series that date again", () => {
    const series = "0199c000-0000-7000-8000-00000000aaaa";
    const value = { itemId: id, parentId: home, seriesId: series, occurrence: today };
    const [weekly, own] = [item({ id: series }), item()];
    const skipped = { itemId: series, occurrence: today, skipped: true };
    const after = things([weekly, own], [create(OccurrenceSchema, skipped)]);
    const { isAsLeft } = back(things([weekly]), after, change({ case: "itemCreate", value }));
    expect(isAsLeft(after)).toBe(true);
    const given = create(OccurrenceSchema, { ...skipped, skipped: false });
    expect(isAsLeft(things([weekly, own], [given]))).toBe(false);
  });
});

describe("taking back a change to a space", () => {
  type Values = {
    colour?: string;
    shared?: boolean;
    showDone?: boolean;
    archived?: boolean;
    title?: string;
  };
  const space = ({ title = "Garden", ...values }: Values = {}) => {
    const defaults = { kind: SpaceKind.ORDINARY, colour: "sage", showDone: true };
    const facts = create(SpaceSchema, { ...defaults, ...values });
    return item({ parentId: "", position: "", title, space: facts });
  };

  it("puts back its colour, unless someone has changed it since", () => {
    const { changes, isAsLeft } = back(
      things([space()]),
      things([space({ colour: "plum" })]),
      change({ case: "spaceSetColour", value: { spaceId: id, colour: "plum" } }),
    );
    expect(changes).toMatchObject([
      { case: "spaceSetColour", value: { spaceId: id, colour: "sage" } },
    ]);
    expect(changes).toHaveLength(1);
    expect(isAsLeft(things([space({ colour: "plum", shared: true })]))).toBe(true);
    expect(isAsLeft(things([space({ colour: "moss" })]))).toBe(false);
  });

  it("puts back who sees it, whatever the household called it since", () => {
    const { changes, isAsLeft } = back(
      things([space()]),
      things([space({ shared: true })]),
      change({ case: "spaceSetShared", value: { spaceId: id, shared: true } }),
    );
    expect(changes).toMatchObject([
      { case: "spaceSetShared", value: { spaceId: id, shared: false } },
    ]);
    expect(changes).toHaveLength(1);
    expect(isAsLeft(things([space({ shared: true, title: "Garden 2" })]))).toBe(true);
    expect(isAsLeft(things([space()]))).toBe(false);
  });

  it("puts back whether it shows its done tasks", () => {
    const { changes, isAsLeft } = back(
      things([space()]),
      things([space({ showDone: false })]),
      change({ case: "spaceSetShowDone", value: { spaceId: id, showDone: false } }),
    );
    expect(changes).toMatchObject([
      { case: "spaceSetShowDone", value: { spaceId: id, showDone: true } },
    ]);
    expect(changes).toHaveLength(1);
    expect(isAsLeft(things([space({ showDone: false, colour: "plum" })]))).toBe(true);
    expect(isAsLeft(things([space()]))).toBe(false);
  });

  it.each([true, false])("puts back whether it's archived, after archived: %s", (archived) => {
    const { changes, isAsLeft } = back(
      things([space({ archived: !archived })]),
      things([space({ archived })]),
      change({ case: "spaceSetArchived", value: { spaceId: id, archived } }),
    );
    expect(changes).toMatchObject([
      { case: "spaceSetArchived", value: { spaceId: id, archived: !archived } },
    ]);
    expect(changes).toHaveLength(1);
    expect(isAsLeft(things([space({ archived, colour: "plum" })]))).toBe(true);
    expect(isAsLeft(things([space({ archived: !archived })]))).toBe(false);
  });
});

describe("taking back what someone did in the Budget", () => {
  const { BUDGET, SUBSCRIPTION } = BudgetKind;
  const monthly = "FREQ=MONTHLY;BYMONTHDAY=1";
  const priced = (kind: BudgetKind, amount: bigint, values: Partial<Item> = {}) =>
    item({ budget: create(BudgetItemSchema, { kind, amount }), ...values });

  it("puts back an amount", () => {
    const { changes } = back(
      things([priced(SUBSCRIPTION, 36_99n)]),
      things([priced(SUBSCRIPTION, 40_00n)]),
      ...changeAmount(id, 40_00),
    );
    expect(changes).toMatchObject([
      { case: "budgetSetAmount", value: { itemId: id, amount: 36_99n } },
    ]);
  });

  it("puts back a kind with the place it had, and what the new one couldn't keep", () => {
    const kind = change({ case: "budgetSetKind", value: { itemId: id, kind: BUDGET, due: "" } });
    const moves = change({ case: "move", value: { id, parentId: home, position: "D" } });
    const { changes, isAsLeft } = back(
      things([priced(SUBSCRIPTION, 36_99n, { when, repeat: "FREQ=WEEKLY", task: true })]),
      things([priced(BUDGET, 36_99n, { repeat: monthly, position: "D" })]),
      kind,
      moves,
    );
    expect(changes).toMatchObject([
      { case: "budgetSetKind", value: { itemId: id, kind: SUBSCRIPTION, due: today } },
      { case: "itemSetRepeat", value: { itemId: id, repeat: "FREQ=WEEKLY" } },
      { case: "itemSetTask", value: { itemId: id, task: true } },
      { case: "move", value: { id, parentId: home, position: "B" } },
    ]);
    const since = priced(SUBSCRIPTION, 36_99n, { when, repeat: monthly, position: "E" });
    expect(isAsLeft(things([since]))).toBe(false);
  });

  it("deletes a statement they made, and makes one they deleted again", () => {
    const [before, after] = [things([item()]), things([item()], [], [statement({ rate: 19_90 })])];
    const sets = change({
      case: "debtSetStatement",
      value: { statementId: other, itemId: id, on: today, balance: 4_000_00n, rate: 19_90 },
    });
    const undoing = back(before, after, sets);
    expect(undoing.changes).toMatchObject([
      { case: "debtDeleteStatement", value: { statementId: other } },
    ]);
    expect(undoing.newIds.size).toBe(0);
    expect(undoing.isAsLeft(after)).toBe(true);
    expect(undoing.isAsLeft(before)).toBe(false);

    const deletes = change({ case: "debtDeleteStatement", value: { statementId: other } });
    const { changes, newIds } = back(after, before, deletes);
    const [again, ...more] = changes;
    expect(again).toMatchObject({
      case: "debtSetStatement",
      value: { itemId: id, on: today, balance: 4_000_00n, rate: 19_90 },
    });
    expect(newIds.get(other)).not.toBe(other);
    expect(again?.value).toMatchObject({ statementId: newIds.get(other) });
    expect(more).toEqual([]);

    const idNow = (was: string) => newIds.get(was) ?? was;
    const returned = things([item()], [], [statement({ id: idNow(other), rate: 19_90 })]);
    expect(undoing.isAsLeft(returned, idNow)).toBe(true);
  });
});

describe("whether something is still as someone left it", () => {
  const moves = change({ case: "move", value: { id, parentId: home, position: "C" } });
  const { isAsLeft } = back(things([line()]), things([line({ position: "C" })]), moves);

  it("is only about what they changed", () => {
    expect(isAsLeft(things([line({ position: "C", text: "Two geese" })]))).toBe(true);
    expect(isAsLeft(things([line({ position: "D" })]))).toBe(false);
    expect(isAsLeft(things([]))).toBe(false);
  });

  it("isn't so for something they added once someone wrote in it", () => {
    const made = change({ case: "lineCreate", value: { lineId: id, parentId: home } });
    const added = back(things([]), things([line()]), made);
    expect(added.isAsLeft(things([line({ position: "D" })]))).toBe(true);
    expect(added.isAsLeft(things([line({ text: "Two geese" })]))).toBe(false);
  });

  describe("when they made a line an item", () => {
    const turns = (task: boolean) =>
      change({ case: "lineTurnIntoItem", value: { lineId: id, title: "Goose", task } });
    const made = back(things([line()]), things([item({ task: true })]), turns(true));

    it("is so wherever someone moved it since", () => {
      expect(made.isAsLeft(things([item({ task: true })]))).toBe(true);
      expect(made.isAsLeft(things([item({ task: true, position: "D" })]))).toBe(true);
    });

    it.each<[string, Partial<Item>]>([
      ["gave it a date", { when }],
      ["made it repeat", { when, repeat: "FREQ=WEEKLY", repeatFrom: RepeatFrom.SCHEDULE }],
      ["picked its icon", { icon: "wine" }],
      ["renamed it", { title: "Two geese" }],
      ["made it something other than a task", { task: false }],
    ])("isn't so once someone %s", (_, since) => {
      expect(made.isAsLeft(things([item({ task: true, ...since })]))).toBe(false);
    });

    it("isn't so once someone made it a task", () => {
      const setsWhen = change({ case: "itemSetWhen", value: { itemId: id, when } });
      const dated = back(things([line()]), things([item({ when })]), turns(false), setsWhen);
      expect(dated.isAsLeft(things([item({ when })]))).toBe(true);
      expect(dated.isAsLeft(things([item({ when, task: true })]))).toBe(false);
    });

    it("isn't so once someone moved one of its dates", () => {
      const repeats = { repeat: "FREQ=WEEKLY", repeatFrom: RepeatFrom.SCHEDULE };
      const weekly = item({ when, ...repeats });
      const sets = [
        change({ case: "itemSetWhen", value: { itemId: id, when } }),
        change({ case: "itemSetRepeat", value: { itemId: id, ...repeats } }),
      ];
      const { isAsLeft } = back(things([line()]), things([weekly]), turns(false), ...sets);
      const moved = { itemId: id, occurrence: "2026-12-29", when: { starts: "2026-12-30" } };
      expect(isAsLeft(things([weekly]))).toBe(true);
      expect(isAsLeft(things([weekly], [create(OccurrenceSchema, moved)]))).toBe(false);
    });
  });

  it.each<[string, Things]>([
    ["ticked it", things([item({ task: true })], [], [], [tick()])],
    ["wrote in it", things([item({ task: true }), line({ id: other, parentId: id })])],
    ["put an item in it", things([item({ task: true }), item({ id: other, parentId: id })])],
    [
      "linked to it",
      things([item({ task: true }), line({ id: other, text: `See [](item:${id})` })]),
    ],
  ])("isn't so for a line they made a task once someone %s", (_, now) => {
    const value = { lineId: id, title: "Goose", task: true };
    const after = things([item({ task: true })]);
    const { isAsLeft } = back(things([line()]), after, change({ case: "lineTurnIntoItem", value }));
    expect(isAsLeft(after)).toBe(true);
    expect(isAsLeft(now)).toBe(false);
  });

  it("is so for a line they opened, with only what they wrote in it", () => {
    const [mine, theirs] = [newId(), newId()];
    const written = line({ id: mine, parentId: id, text: "Goose fat" });
    const after = things([item(), written]);
    const { isAsLeft } = back(
      things([line()]),
      after,
      change({ case: "lineTurnIntoItem", value: { lineId: id, title: "Goose" } }),
      change({ case: "lineCreate", value: { lineId: mine, parentId: id, text: "Goose fat" } }),
    );
    expect(isAsLeft(after)).toBe(true);
    expect(isAsLeft(things([item(), written, line({ id: theirs, parentId: id })]))).toBe(false);
  });

  describe("when they added something", () => {
    const task = (values: Partial<Item> = {}) => item({ task: true, ...values });
    const added = back(
      things([]),
      things([task()]),
      change({ case: "itemCreate", value: { itemId: id, parentId: home, title: "Goose" } }),
    );
    const inside = (values: Partial<Line> = {}) =>
      line({ id: other, parentId: id, text: "", ...values });

    it("is so wherever someone moved it since, also with an empty line in it", () => {
      expect(added.isAsLeft(things([task({ position: "D" })]))).toBe(true);
      expect(added.isAsLeft(things([task(), inside()]))).toBe(true);
    });

    it.each<[string, Things]>([
      ["gave it a date", things([task({ when })])],
      ["made it repeat", things([task({ repeat: "FREQ=WEEKLY" })])],
      ["picked its icon", things([task({ icon: "wine" })])],
      ["made it something other than a task", things([item()])],
      ["ticked it", things([task()], [], [], [tick()])],
      ["wrote in it", things([task(), inside({ text: "Goose fat" })])],
      ["put a picture in it", things([task(), inside({ kind: LineKind.PICTURE })])],
      ["moved one of its dates", things([task()], [create(OccurrenceSchema, { ...moved })])],
      ["gave it a statement", things([task()], [], [statement()])],
      ["deleted it", things([])],
    ])("isn't so once someone %s", (_, now) => {
      expect(added.isAsLeft(now)).toBe(false);
    });
  });

  it("is so for a tick until someone else takes it away, or ticks it again", () => {
    const [before, after] = [things([item()]), things([item()], [], [], [tick()])];
    const ticks = back(before, after, changeTick(id, "", true, today));
    expect(ticks.isAsLeft(after)).toBe(true);
    expect(ticks.isAsLeft(before)).toBe(false);
    expect(ticks.isAsLeft(things([item()], [], [], [tick(newId())]))).toBe(false);
  });

  it("is so for a tick that came back with a new id", () => {
    const [before, after] = [things([item()]), things([item()], [], [], [tick()])];
    const ticks = back(before, after, changeTick(id, "", true, today));
    const unticks = back(after, before, changeTick(id, "", false, today));
    const [again] = unticks.changes;
    const tickId = again?.case === "itemTick" ? again.value.tickId : "";
    const idNow = (was: string) => unticks.newIds.get(was) ?? was;
    expect(ticks.isAsLeft(things([item()], [], [], [tick(tickId)]), idNow)).toBe(true);
  });

  it("isn't so for a statement they deleted once its Debt is gone", () => {
    const deletes = change({ case: "debtDeleteStatement", value: { statementId: other } });
    const { isAsLeft } = back(things([item()], [], [statement()]), things([item()]), deletes);
    expect(isAsLeft(things([item()]))).toBe(true);
    expect(isAsLeft(things([]))).toBe(false);
  });

  it("isn't so for one date of something that repeats once someone moved or skipped it", () => {
    const occurrence = "2026-12-29";
    const row = (starts: string) =>
      create(OccurrenceSchema, { itemId: id, occurrence, when: { starts } });
    const weekly = item({ when, repeat: "FREQ=WEEKLY", repeatFrom: RepeatFrom.SCHEDULE });
    const [moved, skipped] = [
      row("2026-12-30"),
      create(OccurrenceSchema, { itemId: id, occurrence, skipped: true }),
    ];
    const { when: value } = moved;
    const moves = change({ case: "occurrenceSet", value: { itemId: id, occurrence, when: value } });
    const { isAsLeft } = back(things([weekly]), things([weekly], [moved]), moves);
    expect(isAsLeft(things([item({ ...weekly, title: "Two geese" })], [moved]))).toBe(true);
    expect(isAsLeft(things([weekly], [row("2026-12-31")]))).toBe(false);
    expect(isAsLeft(things([weekly], [skipped]))).toBe(false);
  });

  describe("when they changed a date or how often it comes", () => {
    const [monthly, weekly] = ["FREQ=MONTHLY", "FREQ=WEEKLY"];
    const { SCHEDULE, TICK } = RepeatFrom;
    const later = create(WhenSchema, { starts: "2026-12-30" });
    const comes = (values: Partial<Item> = {}) =>
      things([item({ when, repeat: monthly, repeatFrom: SCHEDULE, ...values })]);
    const setsRepeat = (repeat: string) =>
      change({ case: "itemSetRepeat", value: { itemId: id, repeat, repeatFrom: SCHEDULE } });
    const setsLater = change({ case: "itemSetWhen", value: { itemId: id, when: later } });

    it("isn't so for how often it comes once someone changed its date", () => {
      const undoing = back(comes(), comes({ repeat: weekly }), setsRepeat(weekly));
      expect(undoing.isAsLeft(comes({ repeat: weekly, title: "Two geese" }))).toBe(true);
      expect(undoing.isAsLeft(comes({ repeat: weekly, when: later }))).toBe(false);
    });

    it("isn't so for a date once someone changed how often it comes", () => {
      const undoing = back(comes(), comes({ when: later }), setsLater);
      expect(undoing.changes).toMatchObject([{ case: "itemSetWhen", value: { when } }]);
      expect(undoing.changes).toHaveLength(1);
      expect(undoing.isAsLeft(comes({ when: later, icon: "wine" }))).toBe(true);
      expect(undoing.isAsLeft(comes({ when: later, repeat: weekly }))).toBe(false);
      expect(undoing.isAsLeft(comes({ when: later, repeatFrom: TICK }))).toBe(false);
    });

    it("isn't so for a repeat they stopped once someone changed its date", () => {
      const stopped = { repeat: "", repeatFrom: RepeatFrom.UNSPECIFIED };
      const undoing = back(comes(), comes(stopped), setsRepeat(""));
      expect(undoing.isAsLeft(comes(stopped))).toBe(true);
      expect(undoing.isAsLeft(comes({ ...stopped, when: later }))).toBe(false);
      expect(undoing.isAsLeft(comes({ ...stopped, when: undefined }))).toBe(false);
    });

    describe("and someone moved one of its dates since", () => {
      const moved = (occurrence: string, starts: string) =>
        create(OccurrenceSchema, { itemId: id, occurrence, when: { starts } });
      const withDates = ({ item: items }: Things, ...occurrences: Occurrence[]) =>
        things([...items.values()], occurrences);
      const [first, second] = [moved(today, "2026-12-23"), moved("2026-12-29", "2026-12-30")];
      const undoing = back(comes(), comes({ repeat: weekly }), setsRepeat(weekly));

      it("isn't so when it didn't come on that day before", () => {
        expect(undoing.isAsLeft(withDates(comes({ repeat: weekly }), second))).toBe(false);
      });

      it("is so when it came on that day before too, so the date stays", () => {
        expect(undoing.isAsLeft(withDates(comes({ repeat: weekly }), first))).toBe(true);
      });

      it("is so when that date is only skipped", () => {
        const skipped = { itemId: id, occurrence: "2026-12-29", skipped: true };
        const now = withDates(comes({ repeat: weekly }), create(OccurrenceSchema, skipped));
        expect(undoing.isAsLeft(now)).toBe(true);
      });

      it("is so when the date had moved before they changed how often it comes", () => {
        const [before, after] = [comes(), comes({ repeat: weekly })].map((each) =>
          withDates(each, second),
        ) as [Things, Things];
        expect(back(before, after, setsRepeat(weekly)).isAsLeft(after)).toBe(true);
      });

      it("isn't so when it didn't repeat before", () => {
        const once = comes({ repeat: "", repeatFrom: RepeatFrom.UNSPECIFIED });
        const { isAsLeft } = back(once, comes({ repeat: weekly }), setsRepeat(weekly));
        expect(isAsLeft(withDates(comes({ repeat: weekly }), first))).toBe(false);
      });

      it("is so for the date it's on alone when the next one came from its tick before", () => {
        const fromTick = comes({ task: true, repeat: "FREQ=DAILY", repeatFrom: TICK });
        const now = comes({ task: true, repeat: weekly });
        const { isAsLeft } = back(fromTick, now, setsRepeat(weekly));
        expect(isAsLeft(withDates(now, first))).toBe(true);
        expect(isAsLeft(withDates(now, second))).toBe(false);
      });
    });
  });
});

describe("taking back what someone did to a habit", () => {
  const ofHabit = { task: false, habit: create(HabitSchema, { colour: "sage" }) };

  it("starts one they deleted again, before its date comes back", () => {
    const repeat = "FREQ=DAILY";
    const before = item({ ...ofHabit, when, repeat, repeatFrom: RepeatFrom.SCHEDULE });
    const endedAt = timestampFromDate(new Date("2026-12-22T10:00Z"));
    const after = item({ habit: create(HabitSchema, { colour: "sage", endedAt }) });
    const inside = line({ id: other, parentId: id });
    const did = deleteHabit(before, { isTicked: true, inside: [other] });

    const { changes, isAsLeft } = back(things([before, inside]), things([after]), ...did);
    expect(changes).toMatchObject([
      { case: "restore", value: { id: other } },
      { case: "habitSetEnded", value: { itemId: id, ended: false } },
      { case: "itemSetWhen", value: { itemId: id, when: { starts: today } } },
      { case: "itemSetRepeat", value: { itemId: id, repeat } },
    ]);
    expect(isAsLeft(things([after]))).toBe(true);
    expect(isAsLeft(things([before]))).toBe(false);
  });

  it("gives it its colour back, and takes a tick away", () => {
    const [before, after] = [
      item(ofHabit),
      item({ habit: create(HabitSchema, { colour: "teal" }) }),
    ];
    const { changes } = back(things([before]), things([after]), changeHabitColour(id, "teal"));
    expect(changes).toMatchObject([
      { case: "habitSetColour", value: { itemId: id, colour: "sage" } },
    ]);

    const ticks = [create(TickSchema, { id: other, itemId: id, occurrence: today })];
    const ticked = back(
      things([before]),
      things([before], [], [], ticks),
      changeTick(id, today, true, today),
    );
    expect(ticked.changes).toMatchObject([
      { case: "itemUntick", value: { itemId: id, occurrence: today } },
    ]);
  });
});

describe("whether what someone did is undone already", () => {
  it("is once a line they turned into an item is that line again", () => {
    const turns = change({ case: "lineTurnIntoItem", value: { lineId: id, title: "Goose" } });
    const { isAsBefore } = back(things([line()]), things([item()]), turns);
    expect(isAsBefore(things([line({ position: "D" })]))).toBe(true);
    expect(isAsBefore(things([line({ text: "Two geese" })]))).toBe(false);
    expect(isAsBefore(things([item()]))).toBe(false);
    expect(isAsBefore(things([]))).toBe(false);
  });

  it("is once what they deleted is back, or what they added is gone", () => {
    const deletes = back(things([line()]), things([]), change({ case: "delete", value: { id } }));
    expect(deletes.isAsBefore(things([line()]))).toBe(true);
    expect(deletes.isAsBefore(things([]))).toBe(false);

    const made = change({ case: "lineCreate", value: { lineId: id, parentId: home } });
    const adds = back(things([]), things([line()]), made);
    expect(adds.isAsBefore(things([]))).toBe(true);
    expect(adds.isAsBefore(things([line()]))).toBe(false);
  });
});

describe("whether something someone added has only what they gave it", () => {
  const given = item({ task: true, when });
  const hasOnly = hasOnlyWhatTheyGave([id], things([given]));

  it("is so whatever it's called and wherever it is", () => {
    expect(hasOnly(things([given]))).toBe(true);
    const renamed = item({ task: true, when, title: "Two geese", parentId: other, position: "D" });
    expect(hasOnly(things([renamed]))).toBe(true);
  });

  it("isn't so once it has another date, a tick or words inside, or is gone", () => {
    const later = create(WhenSchema, { starts: "2026-12-30" });
    expect(hasOnly(things([item({ task: true, when: later })]))).toBe(false);
    expect(hasOnly(things([given], [], [], [tick()]))).toBe(false);
    expect(hasOnly(things([given, line({ id: other, parentId: id })]))).toBe(false);
    expect(hasOnly(things([]))).toBe(false);
  });

  it("isn't so once a line with nothing in it was made something in turn", () => {
    const blank = line({ id: other, parentId: id, text: "" });
    expect(hasOnly(things([given, blank]))).toBe(true);
    const words = line({ id: newId(), parentId: other, text: "Goose fat" });
    expect(hasOnly(things([given, blank, words]))).toBe(false);
  });
});
