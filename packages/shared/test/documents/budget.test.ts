import { create } from "@bufbuild/protobuf";
import {
  asBudgetKind,
  type BudgetItemValue,
  budgetItemProblem,
  budgetKindName,
  everyBudgetKind,
  isDated,
  isPayable,
  monthlyAmount,
} from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { ItemSchema, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { describe, expect, it } from "vitest";

const on = (starts: string, ends = "") => ({ starts, ends, timeZone: "" });

const rent: BudgetItemValue = {
  kind: BudgetKind.EXPENSE,
  amount: 100_00,
  task: true,
  when: on("2027-01-15"),
  repeat: "FREQ=MONTHLY",
  repeatFrom: RepeatFrom.SCHEDULE,
};

const food: BudgetItemValue = { ...rent, kind: BudgetKind.BUDGET, task: false, when: null };

const { INCOME, EXPENSE, DEBT, SUBSCRIPTION, BUDGET } = BudgetKind;

describe("the kinds of budget item", () => {
  it("are in the order the Budget shows them, each with a name", () => {
    expect(everyBudgetKind).toEqual([INCOME, EXPENSE, DEBT, SUBSCRIPTION, BUDGET]);
    expect(everyBudgetKind.map(budgetKindName)).toEqual([
      ...["income", "expense", "debt", "subscription", "budget"],
    ]);
    expect(budgetKindName(BudgetKind.UNSPECIFIED)).toBe(null);
  });

  it("are paid by hand and have a due date but for Income and a Budget", () => {
    expect(everyBudgetKind.filter(isPayable)).toEqual([EXPENSE, DEBT, SUBSCRIPTION]);
    expect(everyBudgetKind.filter(isDated)).toEqual([INCOME, EXPENSE, DEBT, SUBSCRIPTION]);
  });
});

describe("a budget item", () => {
  it("can have no amount yet, and a Budget has no date", () => {
    expect(budgetItemProblem(rent)).toBe(null);
    expect(budgetItemProblem({ ...rent, amount: 0 })).toBe(null);
    expect(budgetItemProblem(food)).toBe(null);
  });

  it.each<[Partial<BudgetItemValue>, RegExp]>([
    [{ kind: BudgetKind.UNSPECIFIED }, /is Income, an Expense/],
    [{ kind: BudgetKind.INCOME }, /is paid by hand/],
    [{ when: null }, /needs the date/],
    [{ ...food, when: on("2027-01-15") }, /A Budget has no date/],
    [{ when: on("2027-01-15T10:00") }, /at no time/],
    [{ when: on("2027-01-15", "2027-01-16") }, /on one day/],
    [{ repeatFrom: RepeatFrom.TICK }, /own dates/],
    [{ amount: -1 }, /more than nothing/],
    [{ amount: 0.5 }, /more than nothing/],
    [{ amount: 10_000_000_000_001 }, /that large/],
    [{ repeat: "FREQ=DAILY" }, /more often than once a week/],
    [{ repeat: "" }, /this rule/],
    [{ ...food, repeat: "FREQ=YEARLY" }, /always comes monthly/],
  ])("can't have %j", (values, problem) => {
    expect(budgetItemProblem({ ...rent, ...values })).toMatch(problem);
  });

  it("can have the largest amount", () => {
    expect(budgetItemProblem({ ...rent, amount: 10_000_000_000_000 })).toBe(null);
  });

  it.each([
    ...["FREQ=WEEKLY", "FREQ=WEEKLY;INTERVAL=2", "FREQ=WEEKLY;INTERVAL=52"],
    ...["FREQ=MONTHLY", "FREQ=MONTHLY;BYMONTHDAY=22", "FREQ=MONTHLY;BYMONTHDAY=1,15"],
    ...["FREQ=MONTHLY;INTERVAL=3", "FREQ=MONTHLY;INTERVAL=12"],
    ...["FREQ=YEARLY", "FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=1"],
  ])("comes by %s, whatever its kind but a Budget", (repeat) => {
    for (const kind of [INCOME, EXPENSE, DEBT, SUBSCRIPTION]) {
      expect(budgetItemProblem({ ...rent, kind, task: false, repeat })).toBe(null);
    }
  });

  it.each<[string, RegExp]>([
    ["FREQ=DAILY;INTERVAL=7", /more often than once a week/],
    ["FREQ=WEEKLY;INTERVAL=53", /less often than once a year/],
    ["FREQ=MONTHLY;INTERVAL=13", /less often than once a year/],
    ["FREQ=YEARLY;INTERVAL=2", /less often than once a year/],
    ["FREQ=WEEKLY;BYDAY=MO", /due date's weekday/],
    ["FREQ=WEEKLY;BYDAY=MO,TH", /due date's weekday/],
    ["FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=1,15", /comes every month/],
    ["FREQ=MONTHLY;COUNT=3", /this rule/],
  ])("can't come by %s", (repeat, problem) => {
    expect(budgetItemProblem({ ...rent, repeat })).toMatch(problem);
  });

  it("comes monthly and no other way when it's a Budget", () => {
    expect(budgetItemProblem({ ...food, repeat: "freq=monthly;interval=1" })).toBe(null);
    for (const repeat of ["FREQ=WEEKLY", "FREQ=MONTHLY;BYMONTHDAY=1"]) {
      expect(budgetItemProblem({ ...food, repeat })).toMatch(/always comes monthly/);
    }
  });

  it("loses what another kind can't keep, and takes a date when it needs one", () => {
    const yearly = { ...rent, repeat: "FREQ=YEARLY" };

    expect(asBudgetKind(yearly, BudgetKind.DEBT, "2027-03-01")).toEqual({
      ...yearly,
      kind: BudgetKind.DEBT,
    });
    expect(asBudgetKind(yearly, BudgetKind.INCOME, "")).toEqual({
      ...yearly,
      kind: BudgetKind.INCOME,
      task: false,
    });
    expect(asBudgetKind(yearly, BudgetKind.BUDGET, "")).toEqual(food);
    expect(asBudgetKind(food, BudgetKind.EXPENSE, "2027-03-01")).toEqual({
      ...food,
      kind: BudgetKind.EXPENSE,
      when: on("2027-03-01"),
    });
  });
});

describe("what a budget item comes to in a month", () => {
  const inMonth = (amount: number, repeat: string) =>
    monthlyAmount(
      create(ItemSchema, { repeat, budget: { kind: EXPENSE, amount: BigInt(amount) } }),
    );

  it("is the amount itself when it comes monthly", () => {
    expect(inMonth(85_00, "FREQ=MONTHLY")).toBe(85_00);
    expect(inMonth(85_00, "FREQ=MONTHLY;BYMONTHDAY=22")).toBe(85_00);
    expect(inMonth(85_00, "FREQ=MONTHLY;BYDAY=-1FR")).toBe(85_00);
  });

  it("counts 52 weeks in a year, divided by 12", () => {
    expect(inMonth(100_00, "FREQ=WEEKLY")).toBe(433_33);
    expect(inMonth(1_200_00, "FREQ=WEEKLY;INTERVAL=2")).toBe(2_600_00);
    expect(inMonth(300_00, "FREQ=WEEKLY;INTERVAL=4")).toBe(325_00);
  });

  it("is double for an amount that comes twice a month", () => {
    expect(inMonth(1_500_00, "FREQ=MONTHLY;BYMONTHDAY=1,15")).toBe(3_000_00);
    expect(inMonth(1_500_00, "FREQ=MONTHLY;BYMONTHDAY=15,-1")).toBe(3_000_00);
  });

  it("spreads an amount that comes every few months, or yearly, over them", () => {
    expect(inMonth(300_00, "FREQ=MONTHLY;INTERVAL=3")).toBe(100_00);
    expect(inMonth(600_00, "FREQ=MONTHLY;INTERVAL=6")).toBe(100_00);
    expect(inMonth(1_200_00, "FREQ=YEARLY")).toBe(100_00);
    expect(inMonth(1_200_00, "FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=1")).toBe(100_00);
  });

  it("is rounded to a whole minor unit, half up", () => {
    expect(inMonth(1, "FREQ=YEARLY")).toBe(0);
    expect(inMonth(6, "FREQ=YEARLY")).toBe(1);
    expect(inMonth(5, "FREQ=MONTHLY;INTERVAL=2")).toBe(3);
    expect(inMonth(100, "FREQ=MONTHLY;INTERVAL=3")).toBe(33);
    expect(inMonth(1, "FREQ=WEEKLY")).toBe(4);
  });

  it("stays exact for the largest amount", () => {
    expect(inMonth(10_000_000_000_000, "FREQ=WEEKLY")).toBe(43_333_333_333_333);
  });

  it("is nothing by a rule a budget item can't have", () => {
    expect(inMonth(100, "FREQ=DAILY")).toBe(0);
    expect(inMonth(100, "FREQ=MONTHLY;COUNT=2")).toBe(0);
  });
});
