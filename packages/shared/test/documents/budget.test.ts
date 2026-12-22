import {
  asBudgetKind,
  type BudgetItemValue,
  budgetItemProblem,
  budgetKindName,
} from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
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

describe("a budget item", () => {
  it("is of a kind with a name", () => {
    expect(budgetKindName(BudgetKind.SUBSCRIPTION)).toBe("subscription");
    expect(budgetKindName(BudgetKind.UNSPECIFIED)).toBe(null);
  });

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
    [{ amount: -1 }, /amount/],
    [{ repeat: "FREQ=DAILY" }, /more often than once a week/],
    [{ repeat: "" }, /this rule/],
    [{ ...food, repeat: "FREQ=YEARLY" }, /always comes monthly/],
  ])("can't have %j", (values, problem) => {
    expect(budgetItemProblem({ ...rent, ...values })).toMatch(problem);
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
