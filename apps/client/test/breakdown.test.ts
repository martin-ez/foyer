import { create } from "@bufbuild/protobuf";
import { DebtStatementSchema } from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import {
  BudgetKind,
  type Item,
  ItemKind,
  ItemSchema,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ListLine, ListLineSchema } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { describe, expect, it } from "vitest";
import {
  type BreakdownLevel,
  breakdownLevels,
  pastEdge,
  stripCuts,
  stripParts,
} from "../src/budget/breakdown";
import { budgetDocument } from "../src/budget/budget-document";

const space = "budget";

function item(
  title: string,
  position: string,
  budgetKind: BudgetKind,
  dollars: number,
  repeat = "FREQ=MONTHLY",
): Item {
  return create(ItemSchema, {
    id: title,
    kind: ItemKind.BUDGET,
    spaceId: space,
    title,
    position,
    budgetKind,
    amount: BigInt(dollars * 100),
    repeat,
    date: "2026-12-01",
  });
}

function heading(id: string, position: string, markdown: string, budgetKind: BudgetKind): ListLine {
  return create(ListLineSchema, {
    id,
    spaceId: space,
    parentId: "",
    position,
    markdown,
    budgetKind,
  });
}

const { INCOME, EXPENSE, DEBT, SUBSCRIPTION, BUDGET } = BudgetKind;

const items = [
  item("Pay", "a", INCOME, 7208),
  item("Phone", "a", EXPENSE, 85),
  item("Rent", "c", EXPENSE, 2100),
  item("Electricity", "d", EXPENSE, 120),
  item("Water", "e", EXPENSE, 30),
  item("Childcare", "g", EXPENSE, 900),
  item("Car insurance", "i", EXPENSE, 90),
  item("Car loan", "a", DEBT, 630),
  item("Streaming", "a", SUBSCRIPTION, 75),
  item("Groceries", "a", BUDGET, 1730),
];
const lines = [
  heading("housing", "b", "## Housing", EXPENSE),
  heading("kids", "f", "## Kids", EXPENSE),
  heading("car", "h", "## **Car**", EXPENSE),
];
const document = budgetDocument(items, lines);

const named = (level: { parts: readonly { name: string; amount: number }[] }) =>
  level.parts.map(({ name, amount }) => [name, amount / 100]);

describe("breakdownLevels", () => {
  it("cuts the month's income into the four kinds of money going out, with shares of what goes out", () => {
    const [month, ...more] = breakdownLevels(document, null);
    expect(more).toEqual([]);
    expect(named(month ?? { parts: [] })).toEqual([
      ["Expenses", 3325],
      ["Debt", 630],
      ["Subscriptions", 75],
      ["Budgets", 1730],
    ]);
    expect(month?.whole).toBe(720_800);
    expect(month?.shareOf).toBe(576_000);
    expect(month?.comesIn).toBe(720_800);
    expect(month?.parts.every(({ opens, items }) => opens && items === null)).toBe(true);
  });

  it("lets the month's strip stand for what goes out when that's more than the income", () => {
    const [month] = breakdownLevels(budgetDocument([item("Rent", "a", EXPENSE, 900)], []), null);
    expect(month?.whole).toBe(90_000);
    expect(month?.comesIn).toBe(0);
    expect(month?.parts.map(({ opens }) => opens)).toEqual([true, false, false, false]);
  });

  it("opens a kind in the list's order: its items under no heading, then its headings, with how many items each holds", () => {
    const [, expenses] = breakdownLevels(document, { kind: "expense", headings: [] });
    expect(expenses?.name).toBe("Expenses");
    expect(expenses?.whole).toBe(332_500);
    expect(expenses?.comesIn).toBeNull();
    expect(named(expenses ?? { parts: [] })).toEqual([
      ["Phone", 85],
      ["Housing", 2250],
      ["Kids", 900],
      ["Car", 90],
    ]);
    expect(expenses?.parts.map(({ items, opens }) => [items, opens])).toEqual([
      [null, false],
      [3, true],
      [1, true],
      [1, true],
    ]);
  });

  it("gives each heading its items, in the list's order, and an item or a kind none", () => {
    const [month, expenses] = breakdownLevels(document, { kind: "expense", headings: [] });
    expect(month?.parts.every(({ under }) => under.length === 0)).toBe(true);
    expect(expenses?.parts.map(({ name, under }) => [name, named({ parts: under })])).toEqual([
      ["Phone", []],
      [
        "Housing",
        [
          ["Rent", 2100],
          ["Electricity", 120],
          ["Water", 30],
        ],
      ],
      ["Kids", [["Childcare", 900]]],
      ["Car", [["Car insurance", 90]]],
    ]);
  });

  it("opens a heading into what's under it, a heading below it holding what follows it", () => {
    const nested = budgetDocument(items, [
      ...lines,
      heading("water", "dd", "### Water and power", EXPENSE),
    ]);
    const [, expenses, housing] = breakdownLevels(nested, {
      kind: "expense",
      headings: ["housing"],
    });
    const housingPart = expenses?.parts.find(({ id }) => id === "housing");
    expect(named({ parts: housingPart ? [housingPart] : [] })).toEqual([["Housing", 2250]]);
    expect(named({ parts: housingPart?.under ?? [] })).toEqual([
      ["Rent", 2100],
      ["Electricity", 120],
      ["Water", 30],
    ]);
    expect(named(housing ?? { parts: [] })).toEqual([
      ["Rent", 2100],
      ["Electricity", 120],
      ["Water and power", 30],
    ]);
    expect(housing?.parts[2]?.items).toBe(1);
  });

  it("leaves out a Debt paid off before the month, counting it as no item under its heading", () => {
    const loans = [
      { ...item("Car loan", "c", DEBT, 630), date: "2026-11-22" },
      { ...item("Student loan", "d", DEBT, 200), date: "2026-11-22" },
    ];
    const paidOff = create(DebtStatementSchema, {
      id: "paid",
      itemId: "Car loan",
      on: "2026-10-30",
      balance: 0n,
      rate: 0,
    });
    const withLoans = budgetDocument(
      [...items.filter(({ budgetKind }) => budgetKind !== DEBT), ...loans],
      [...lines, heading("loans", "b", "## Loans", DEBT)],
      { on: "2026-12-17", statements: [paidOff] },
    );
    const [month, debt] = breakdownLevels(withLoans, { kind: "debt", headings: [] });
    expect(named(month ?? { parts: [] })[1]).toEqual(["Debt", 200]);
    expect(debt?.parts.map(({ name, amount, items }) => [name, amount / 100, items])).toEqual([
      ["Loans", 200, 1],
    ]);
  });

  it("leaves out headings with nothing under them, and stops at a step that's gone", () => {
    const withEmpty = budgetDocument(items, [...lines, heading("empty", "j", "## Later", EXPENSE)]);
    const levels = breakdownLevels(withEmpty, { kind: "expense", headings: ["empty"] });
    expect(levels.map(({ name }) => name)).toEqual(["The month", "Expenses"]);
    expect(levels[1]?.parts.map(({ name }) => name)).not.toContain("Later");
    const gone = breakdownLevels(document, { kind: "subscription", headings: ["housing"] });
    expect(gone.map(({ name }) => name)).toEqual(["The month", "Subscriptions"]);
  });

  it("counts an item by what it comes to in a month", () => {
    const weekly = budgetDocument([item("Lunch", "a", BUDGET, 30, "FREQ=WEEKLY")], []);
    const [, budgets] = breakdownLevels(weekly, { kind: "budget", headings: [] });
    expect(named(budgets ?? { parts: [] })).toEqual([["Lunch", 130]]);
  });

  it("doesn't open a kind with nothing in it", () => {
    const levels = breakdownLevels(document, { kind: "income", headings: [] });
    expect(levels.map(({ name }) => name)).toEqual(["The month"]);
  });

  it("reads the plan as the plan, with nothing drafted", () => {
    const levels = breakdownLevels(document, { kind: "expense", headings: [] });
    const marks = levels.flatMap((level) => [level, ...level.parts].map(({ drafted }) => drafted));
    expect(new Set(marks.map(({ is }) => is))).toEqual(new Set(["same"]));
  });

  it("lays a draft over the plan: what it changes from the plan's amount, adds and takes out", () => {
    const drafted = budgetDocument(
      [
        ...items.map((each) => (each.id === "Rent" ? { ...each, amount: 240_000n } : each)),
        item("Gym", "a5", EXPENSE, 50),
      ],
      lines,
      { takenOut: new Set(["Phone"]) },
    );

    const [month, expenses] = breakdownLevels(drafted, { kind: "expense", headings: [] }, document);

    expect(month?.drafted).toEqual({ is: "changed", was: 576_000 });
    expect(month?.parts[0]?.drafted).toEqual({ is: "changed", was: 332_500 });
    expect(month?.parts[1]?.drafted).toEqual({ is: "same" });
    expect(expenses?.amount).toBe(359_000);
    expect(expenses?.parts.map(({ name, drafted }) => [name, drafted])).toEqual([
      ["Phone", { is: "removed" }],
      ["Gym", { is: "added" }],
      ["Housing", { is: "changed", was: 225_000 }],
      ["Kids", { is: "same" }],
      ["Car", { is: "same" }],
    ]);
    expect(expenses?.parts[2]?.under.map(({ name, drafted }) => [name, drafted])).toEqual([
      ["Rent", { is: "changed", was: 210_000 }],
      ["Electricity", { is: "same" }],
      ["Water", { is: "same" }],
    ]);
  });

  it("marks a heading's items by what the draft does to them, wherever the plan had them in the kind", () => {
    const drafted = budgetDocument(
      [
        ...items.map((each) => (each.id === "Phone" ? { ...each, position: "ca" } : each)),
        item("Gas", "cb", EXPENSE, 40),
      ],
      lines,
      { takenOut: new Set(["Water"]) },
    );

    const [, expenses] = breakdownLevels(drafted, { kind: "expense", headings: [] }, document);

    expect(expenses?.parts[0]?.under.map(({ name, drafted }) => [name, drafted])).toEqual([
      ["Rent", { is: "same" }],
      ["Phone", { is: "same" }],
      ["Gas", { is: "added" }],
      ["Electricity", { is: "same" }],
      ["Water", { is: "removed" }],
    ]);
  });

  it("marks an item the draft moves out of a heading by what the draft does to it, not as added", () => {
    const drafted = budgetDocument(
      items.map((each) => {
        if (each.id === "Rent") return { ...each, position: "a5" };
        if (each.id === "Water") return { ...each, position: "a6", amount: 4_000n };
        return each;
      }),
      lines,
    );

    const [, expenses] = breakdownLevels(drafted, { kind: "expense", headings: [] }, document);

    expect(expenses?.parts.map(({ name, drafted }) => [name, drafted])).toEqual([
      ["Phone", { is: "same" }],
      ["Rent", { is: "same" }],
      ["Water", { is: "changed", was: 3_000 }],
      ["Housing", { is: "changed", was: 225_000 }],
      ["Kids", { is: "same" }],
      ["Car", { is: "same" }],
    ]);
  });

  it("marks an opened heading's items by where the plan had them in the kind, under a heading the draft adds too", () => {
    const drafted = budgetDocument(
      items.map((each) => (each.id === "Phone" ? { ...each, position: "ga" } : each)),
      [...lines, heading("home", "bb", "## Home", EXPENSE)],
    );

    const [, , home] = breakdownLevels(drafted, { kind: "expense", headings: ["home"] }, document);
    const [, , kids] = breakdownLevels(drafted, { kind: "expense", headings: ["kids"] }, document);

    expect(home?.drafted).toEqual({ is: "added" });
    expect(home?.parts.map(({ name, drafted }) => [name, drafted])).toEqual([
      ["Rent", { is: "same" }],
      ["Electricity", { is: "same" }],
      ["Water", { is: "same" }],
    ]);
    expect(kids?.parts.map(({ name, drafted }) => [name, drafted])).toEqual([
      ["Childcare", { is: "same" }],
      ["Phone", { is: "same" }],
    ]);
  });
});

describe("stripParts", () => {
  const cutsOf = (level: BreakdownLevel | undefined) =>
    level ? stripParts(level).map(({ part, amount, out }) => [part.name, amount / 100, out]) : [];
  const noDebt = budgetDocument(
    items.filter(({ budgetKind }) => budgetKind !== DEBT),
    lines,
  );

  it("leaves a kind with nothing in it out of the month's strip, and keeps its line", () => {
    const [month] = breakdownLevels(noDebt, null);
    expect(cutsOf(month)).toEqual([
      ["Expenses", 3325, false],
      ["Subscriptions", 75, false],
      ["Budgets", 1730, false],
    ]);
    expect(named(month ?? { parts: [] })).toContainEqual(["Debt", 0]);
  });

  it("cuts a kind a draft takes to nothing as long as the plan has it, as what the draft takes out", () => {
    const drafted = budgetDocument(items, lines, { takenOut: new Set(["Car loan"]) });
    const [month] = breakdownLevels(drafted, null, document);
    expect(cutsOf(month)).toEqual([
      ["Expenses", 3325, false],
      ["Debt", 630, true],
      ["Subscriptions", 75, false],
      ["Budgets", 1730, false],
    ]);
    expect(month?.parts[1]).toMatchObject({ amount: 0, drafted: { is: "changed", was: 63_000 } });
  });

  it("cuts what a draft takes out of a kind as long as it was, and a kind the plan had nothing in only once the draft adds to it", () => {
    const drafted = budgetDocument(
      [
        ...items.filter(({ budgetKind }) => budgetKind !== DEBT),
        item("Student loan", "b", DEBT, 200),
      ],
      lines,
      { takenOut: new Set(["Phone"]) },
    );
    const [month, expenses] = breakdownLevels(drafted, { kind: "expense", headings: [] }, noDebt);
    expect(cutsOf(month)[1]).toEqual(["Debt", 200, false]);
    expect(cutsOf(expenses)).toEqual([
      ["Phone", 85, true],
      ["Housing", 2250, false],
      ["Kids", 900, false],
      ["Car", 90, false],
    ]);
  });
});

describe("stripCuts", () => {
  it("cuts the strip by the parts' shares of the whole, a gap apart, with what's left as bare paper", () => {
    const { cuts, bare } = stripCuts([50, 30], 100, 106, 3, 4);
    expect(cuts).toEqual([
      { x: 0, width: 50 },
      { x: 53, width: 30 },
    ]);
    expect(bare).toEqual({ x: 86, width: 20 });
  });

  it("gives a small part the least width and shares the rest", () => {
    const { cuts, bare } = stripCuts([99, 1], 100, 103, 3, 4);
    expect(cuts).toEqual([
      { x: 0, width: 96 },
      { x: 99, width: 4 },
    ]);
    expect(bare).toBeNull();
  });

  it("fills the strip when the parts come to more than the whole", () => {
    const { cuts, bare } = stripCuts([60, 60], 100, 123, 3, 4);
    expect(cuts.map(({ width }) => width)).toEqual([60, 60]);
    expect(bare).toBeNull();
  });

  it("leaves the strip bare with nothing to cut", () => {
    expect(stripCuts([], 0, 300, 3, 4)).toEqual({ cuts: [], bare: { x: 0, width: 300 } });
    expect(stripCuts([], 500, 300, 3, 4)).toEqual({ cuts: [], bare: { x: 0, width: 300 } });
  });
});

describe("pastEdge", () => {
  it("runs from as far along the cuts as the edge is along the amounts to the last cut's end", () => {
    const { cuts } = stripCuts([60, 60], 100, 123, 3, 4);
    expect(pastEdge([60, 60], cuts, 100)).toEqual({ x: 103, width: 20 });
    expect(pastEdge([60, 60], cuts, 30)).toEqual({ x: 30, width: 93 });
  });

  it("starts at the next cut with something in it when the edge falls between two", () => {
    const { cuts } = stripCuts([50, 0, 50], 50, 110, 3, 4);
    expect(pastEdge([50, 0, 50], cuts, 50)).toEqual({ x: cuts[2]?.x, width: cuts[2]?.width });
  });

  it("runs the whole strip with nothing coming in", () => {
    const { cuts } = stripCuts([0, 40, 60], 100, 106, 3, 4);
    expect(pastEdge([0, 40, 60], cuts, 0)).toEqual({
      x: cuts[1]?.x,
      width: 106 - (cuts[1]?.x ?? 0),
    });
  });

  it("ends at the last cut with something in it", () => {
    const { cuts } = stripCuts([60, 60, 0], 100, 130, 3, 4);
    expect(cuts.at(-1)).toEqual({ x: 126, width: 4 });
    expect(pastEdge([60, 60, 0], cuts, 100)).toEqual({ x: 103, width: 20 });
  });

  it("is null when the amounts come to no more than the edge", () => {
    const { cuts } = stripCuts([50, 30], 100, 106, 3, 4);
    expect(pastEdge([50, 30], cuts, 100)).toBeNull();
    expect(pastEdge([50, 50], stripCuts([50, 50], 100, 103, 3, 4).cuts, 100)).toBeNull();
    expect(pastEdge([], [], 0)).toBeNull();
  });
});
