import { create } from "@bufbuild/protobuf";
import {
  type ChangeValue,
  change,
  changeAmount,
  changeTick,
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
  type Item,
  ItemSchema,
  type Occurrence,
  OccurrenceSchema,
  RepeatFrom,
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

function things(
  rows: (Item | Line)[],
  occurrences: Occurrence[] = [],
  statements: DebtStatement[] = [],
): Things {
  const items = rows.filter((row): row is Item => "title" in row);
  const lines = rows.filter((row): row is Line => "text" in row);
  return {
    item: new Map(items.map((row) => [row.id, row])),
    line: new Map(lines.map((row) => [row.id, row])),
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
  });
});
