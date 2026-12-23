import { create, type MessageInitShape } from "@bufbuild/protobuf";
import {
  atStart,
  type ChangeValue,
  changeAmount,
  changeDue,
  changeOften,
  changeOwed,
  changePaidByHand,
  type DocumentRow,
  headingToItem,
  itemToHeading,
  leaveBudgetItem,
  moveBack,
  moveToKind,
  newBudgetHeading,
  newBudgetItem,
} from "@foyer/shared/documents";
import {
  BudgetKind,
  type DebtStatement,
  DebtStatementSchema,
} from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { type Item, ItemSchema, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";

const { INCOME, EXPENSE, DEBT, SUBSCRIPTION, BUDGET } = BudgetKind;
const today = "2026-12-22";
const lastDays = "FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1";

type Values = Omit<MessageInitShape<typeof ItemSchema>, "$typeName" | "budget">;

const item = (id: string, kind: BudgetKind, amount: number, values: Values = {}): Item =>
  create(ItemSchema, {
    ...{ id, title: id, parentId: "budget", repeat: "FREQ=MONTHLY" },
    repeatFrom: RepeatFrom.SCHEDULE,
    ...(kind === BUDGET ? {} : { when: { starts: "2027-01-05" } }),
    ...values,
    budget: { kind, amount: BigInt(amount) },
  });

const rowOf = (item: Item): DocumentRow => {
  return { is: "item", id: item.id, position: item.position, item };
};
const itemRow = (id: string, position: string, kind = EXPENSE): DocumentRow =>
  rowOf(item(id, kind, 1, { position }));
const headingRow = (id: string, position: string, budgetKind = EXPENSE): DocumentRow => {
  const line = create(LineSchema, { id, kind: LineKind.HEADING, text: id, budgetKind });
  return { is: "line", id, position, line };
};
const expenses = {
  budgetId: "budget",
  kind: EXPENSE,
  rows: [itemRow("phone", "V"), headingRow("housing", "W"), itemRow("rent", "X")],
};
const emptySection = (kind: BudgetKind) => ({ budgetId: "budget", kind, rows: [] });

const valuesOf = (changes: ChangeValue[]) =>
  changes.map((change) => {
    const { $typeName: _, ...value } = change.value as Record<string, unknown>;
    return [change.case, value];
  });

describe("a new budget item", () => {
  it("comes monthly, automatically, from the next first of a month", () => {
    const { id, changes } = newBudgetItem(emptySection(SUBSCRIPTION), null, today);
    expect(changes).toMatchObject([
      {
        case: "itemCreate",
        value: {
          ...{ itemId: id, parentId: "budget", title: "", task: false, repeat: "FREQ=MONTHLY" },
          repeatFrom: RepeatFrom.SCHEDULE,
          when: { starts: "2027-01-01" },
          budget: { kind: SUBSCRIPTION, amount: 0n },
        },
      },
    ]);
    const [onTheFirst] = newBudgetItem(emptySection(INCOME), null, "2027-03-01").changes;
    expect(onTheFirst).toMatchObject({ value: { when: { starts: "2027-03-01" } } });
  });

  it("has no date when it's a Budget", () => {
    const [made] = newBudgetItem(emptySection(BUDGET), null, today).changes;
    expect(made?.case === "itemCreate" && made.value.when).toBe(undefined);
  });

  it("goes after a row, or before the first heading", () => {
    const positionAfter = (after: string | null) => {
      const [made] = newBudgetItem(expenses, after, today).changes;
      return made?.case === "itemCreate" ? made.value.position : "";
    };
    expect(positionAfter("rent") > "X").toBe(true);
    const loose = positionAfter(null);
    expect(loose > "V" && loose < "W").toBe(true);
  });
});

describe("a new heading", () => {
  it("goes in the section of a kind, at its end or after a row", () => {
    const { id, changes } = newBudgetHeading(expenses, null, "Kids");
    const value = { lineId: id, budgetKind: EXPENSE, kind: LineKind.HEADING, text: "Kids" };
    expect(changes).toMatchObject([{ case: "lineCreate", value }]);
    const [atEnd] = changes;
    expect(atEnd?.case === "lineCreate" && atEnd.value.position > "X").toBe(true);
    const [afterPhone] = newBudgetHeading(expenses, "phone").changes;
    expect(afterPhone?.case === "lineCreate" && afterPhone.value.position < "W").toBe(true);
  });
});

describe("rows of the Budget moved to a kind", () => {
  it("changes kind and goes to a place there", () => {
    const changes = moveToKind([rowOf(item("gym", SUBSCRIPTION, 36_99))], expenses, null, today);
    expect(changes).toMatchObject([
      { case: "budgetSetKind", value: { itemId: "gym", kind: EXPENSE, due: "" } },
      { case: "move", value: { id: "gym", parentId: "budget" } },
    ]);
    const [, moved] = changes;
    const position = moved?.case === "move" ? moved.value.position : "";
    expect(position > "V" && position < "W").toBe(true);
  });

  it("is due on the next first of a month when it was a Budget", () => {
    const [becomes] = moveToKind([rowOf(item("fuel", BUDGET, 180_00))], expenses, "rent", today);
    expect(becomes).toMatchObject({ value: { kind: EXPENSE, due: "2027-01-01" } });
  });

  it("only move within their own, and change nothing when they're there", () => {
    const phone = itemRow("phone", "V");
    const changes = moveToKind([phone], expenses, "rent", today);
    expect(changes.map((change) => change.case)).toEqual(["move"]);
    expect(moveToKind([phone], expenses, atStart, today)).toEqual([]);
  });

  it("go there together, in order, where a heading is made again", () => {
    const moved = [headingRow("fun", "a", SUBSCRIPTION), itemRow("gym", "b", SUBSCRIPTION)];
    const changes = moveToKind(moved, expenses, atStart, today);
    expect(changes).toMatchObject([
      { case: "budgetSetKind", value: { itemId: "gym", kind: EXPENSE } },
      { case: "lineCreate", value: { text: "fun", kind: LineKind.HEADING, budgetKind: EXPENSE } },
      { case: "move", value: { id: "gym", parentId: "budget" } },
      { case: "delete", value: { id: "fun" } },
    ]);
    const [, made, gym] = changes;
    const heading = made?.case === "lineCreate" ? made.value : null;
    expect(heading?.lineId).not.toBe("fun");
    const positions = [heading?.position, gym?.case === "move" && gym.value.position, "V"];
    expect(positions).toEqual([...positions].sort());
  });

  it("goes back to where it was, with what the other kind took from it", () => {
    const bill = item("rent", EXPENSE, 900_00, { position: "X", task: true });
    const moved = { case: "move", value: { id: "rent", parentId: "budget", position: "X" } };
    const becomes = { itemId: "rent", kind: EXPENSE };

    expect(moveBack(bill, EXPENSE)).toMatchObject([moved]);
    expect(moveBack(bill, SUBSCRIPTION)).toMatchObject([
      { case: "budgetSetKind", value: { ...becomes, due: "" } },
      moved,
    ]);
    expect(moveBack(bill, BUDGET)).toMatchObject([
      { case: "budgetSetKind", value: { ...becomes, due: "2027-01-05" } },
      { case: "itemSetRepeat", value: { itemId: "rent", repeat: "FREQ=MONTHLY" } },
      { case: "itemSetTask", value: { itemId: "rent", task: true } },
      moved,
    ]);
  });
});

describe("turning a heading into a budget item, and back", () => {
  const words = { text: "Housing", budgetKind: EXPENSE };
  const housing = create(LineSchema, { id: "housing", kind: LineKind.HEADING, ...words });

  it("keeps its words and its place in its own kind", () => {
    const { id, changes } = headingToItem(housing, expenses, today);
    expect(changes).toMatchObject([
      { case: "itemCreate", value: { itemId: id, title: "Housing", budget: { kind: EXPENSE } } },
      { case: "delete", value: { id: "housing" } },
    ]);
    const position = changes[0]?.case === "itemCreate" ? changes[0].value.position : "";
    expect(position > "V" && position < "X").toBe(true);

    const phone = item("phone", EXPENSE, 0, { title: "Phone", position: "V" });
    const turned = itemToHeading(phone, expenses);
    const heading = { lineId: turned.id, text: "Phone", kind: LineKind.HEADING };
    expect(turned.changes).toMatchObject([
      { case: "lineCreate", value: { ...heading, budgetKind: EXPENSE } },
      { case: "delete", value: { id: "phone" } },
    ]);
    const first = turned.changes[0]?.case === "lineCreate" ? turned.changes[0].value.position : "";
    expect(first < "W").toBe(true);
  });

  it("goes with the loose items of another kind", () => {
    const { changes } = headingToItem(housing, { ...expenses, kind: SUBSCRIPTION }, today);
    const [made] = changes;
    expect(made).toMatchObject({ value: { budget: { kind: SUBSCRIPTION } } });
    expect(made?.case === "itemCreate" && made.value.position > "V").toBe(true);
  });
});

describe("how often a budget item comes", () => {
  it("counts from when it's next due, on a shorter month's last day", () => {
    const loan = item("loan", DEBT, 1, { repeat: "FREQ=YEARLY", when: { starts: "2026-12-31" } });
    expect(valuesOf(changeOften(loan, "monthly", today))).toEqual([
      ["itemSetRepeat", { itemId: "loan", repeat: lastDays, repeatFrom: RepeatFrom.SCHEDULE }],
    ]);
    expect(changeOften(loan, "yearly", today)).toEqual([]);
  });

  it("moves a date that passed on to the next, when it's paid automatically", () => {
    const passed = item("gym", SUBSCRIPTION, 1, { when: { starts: "2026-10-05" } });
    expect(changeOften(passed, "weekly", today)).toMatchObject([
      { case: "itemSetWhen", value: { when: { starts: "2027-01-05" } } },
      { case: "itemSetRepeat", value: { repeat: "FREQ=WEEKLY" } },
    ]);
  });

  it("never falls two days apart, twice a month from the end of one", () => {
    const late = item("gym", SUBSCRIPTION, 1, { when: { starts: "2027-01-29" } });
    expect(changeOften(late, "twiceMonthly", today)).toMatchObject([
      { case: "itemSetWhen", value: { when: { starts: "2027-01-31" } } },
      { case: "itemSetRepeat", value: { repeat: "FREQ=MONTHLY;BYMONTHDAY=15,-1" } },
    ]);
  });
});

describe("when a budget item is next due", () => {
  it("changes from then on, with the day its rule falls on", () => {
    expect(changeDue(item("gym", SUBSCRIPTION, 1), "2027-01-31", today)).toMatchObject([
      { case: "itemSetWhen", value: { itemId: "gym", when: { starts: "2027-01-31" } } },
      { case: "itemSetRepeat", value: { itemId: "gym", repeat: lastDays } },
    ]);
  });

  it("changes nothing when it's that day already", () => {
    expect(changeDue(item("gym", SUBSCRIPTION, 1), "2027-01-05", today)).toEqual([]);
  });
});

describe("who pays a budget item", () => {
  it("is someone from its next due date on, not from every one that passed", () => {
    const rent = item("rent", EXPENSE, 1, { when: { starts: "2026-09-05" } });
    expect(changePaidByHand(rent, true, today)).toMatchObject([
      { case: "itemSetWhen", value: { when: { starts: "2027-01-05" } } },
      { case: "itemSetTask", value: { itemId: "rent", task: true } },
    ]);
    expect(changePaidByHand(rent, false, today)).toEqual([]);
  });
});

describe("what a Debt owes", () => {
  const card = item("card", DEBT, 100_00, { when: { starts: "2026-12-05" } });
  const statements: DebtStatement[] = [
    create(DebtStatementSchema, {
      ...{ id: "a", itemId: "card", on: "2026-12-01", balance: 1_000_00n, rate: 0 },
    }),
    create(DebtStatementSchema, { id: "b", itemId: "loan", on: "2026-12-20", balance: 5n }),
  ];

  it("is a new statement of today, which keeps the rate", () => {
    const { statementId, changes } = changeOwed(card, statements, { balance: 700_00 }, today);
    expect(valuesOf(changes)).toEqual([
      ["debtSetStatement", { statementId, itemId: "card", on: today, balance: 700_00n }],
    ]);
  });

  it("stays as worked out for today when only the rate changes", () => {
    const { changes } = changeOwed(card, statements, { rate: 19_90 }, today);
    expect(changes).toMatchObject([{ value: { balance: 900_00n, rate: 19_90 } }]);
  });

  it("is nothing when only a rate was ever given", () => {
    const { changes } = changeOwed(card, [], { rate: 19_90 }, today);
    expect(changes).toMatchObject([{ value: { balance: 0n, rate: 19_90 } }]);
  });
});

describe("leaving a budget item", () => {
  const typed = { title: "Newspaper", amount: 14_50 };

  it("takes the amount typed after its name", () => {
    expect(leaveBudgetItem(item("a", SUBSCRIPTION, 0), typed, true)).toMatchObject([
      { case: "itemSetTitle", value: { itemId: "a", title: "Newspaper" } },
      { case: "budgetSetAmount", value: { itemId: "a", amount: 14_50n } },
    ]);
  });

  it("keeps the amount it has, and a number in its name", () => {
    expect(leaveBudgetItem(item("a", SUBSCRIPTION, 9_00), typed, true)).toEqual([]);
  });

  it("keeps one without an amount, and takes away a new one without anything", () => {
    const nameless = { title: "", amount: null };
    const empty = item("a", SUBSCRIPTION, 0, { title: "" });
    expect(leaveBudgetItem(item("a", SUBSCRIPTION, 0), { ...typed, amount: null }, true)).toEqual(
      [],
    );
    expect(leaveBudgetItem(empty, nameless, true)).toMatchObject([
      { case: "delete", value: { id: "a" } },
    ]);
    expect(leaveBudgetItem(empty, nameless, false)).toEqual([]);
    expect(leaveBudgetItem(item("a", SUBSCRIPTION, 5), nameless, true)).toEqual([]);
  });
});

describe("an amount", () => {
  it("is changed, or cleared with 0", () => {
    expect(changeAmount("a", 0)).toMatchObject([{ value: { itemId: "a", amount: 0n } }]);
  });
});
