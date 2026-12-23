import {
  addDays,
  type BudgetOften,
  budgetItemProblem,
  budgetOftens,
  budgetRepeat,
  dueFrom,
  oftenOf,
  parseRepeat,
  repeatOnceDue,
} from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { describe, expect, it } from "vitest";

const problemOf = (repeat: string, starts = "2027-01-31") =>
  budgetItemProblem({
    kind: BudgetKind.SUBSCRIPTION,
    amount: 10_00,
    task: false,
    when: { starts, ends: "", timeZone: "" },
    repeat,
    repeatFrom: RepeatFrom.SCHEDULE,
  });

const dueDates = (repeat: string, due: string, count: number) => {
  const dates = [due];
  while (dates.length < count) {
    dates.push(dueFrom(due, repeat, addDays(dates.at(-1) ?? due, 1)));
  }
  return dates;
};

describe("how often a budget item comes", () => {
  it.each(
    budgetOftens.flatMap((often) =>
      ["2027-01-05", "2027-01-31", "2028-02-29"].map((due) => [often, due] as const),
    ),
  )("%s from %s is a rule the Budget takes, and is read back", (often, due) => {
    const repeat = budgetRepeat(often, due);
    expect(problemOf(repeat, due)).toBe(null);
    expect(oftenOf(repeat)).toBe(often);
  });

  it.each<[BudgetOften, string, string[]]>([
    ["fortnightly", "2027-01-05", ["2027-01-05", "2027-01-19", "2027-02-02"]],
    ["twiceMonthly", "2027-01-01", ["2027-01-01", "2027-01-15", "2027-02-01"]],
    ["twiceMonthly", "2027-01-16", ["2027-01-16", "2027-02-02", "2027-02-16"]],
    ["monthly", "2027-01-05", ["2027-01-05", "2027-02-05", "2027-03-05"]],
    ["monthly", "2027-01-31", ["2027-01-31", "2027-02-28", "2027-03-31"]],
    ["quarterly", "2027-08-31", ["2027-08-31", "2027-11-30", "2028-02-29"]],
    ["yearly", "2028-02-29", ["2028-02-29", "2029-02-28", "2030-02-28"]],
  ])("%s from %s falls on a shorter month's last day", (often, due, dates) => {
    expect(dueDates(budgetRepeat(often, due), due, dates.length)).toEqual(dates);
  });

  it("is none of the choices for other rules", () => {
    expect(oftenOf("FREQ=MONTHLY;INTERVAL=2")).toBe(null);
    expect(oftenOf("FREQ=MONTHLY;BYDAY=2TU")).toBe(null);
    expect(oftenOf("FREQ=DAILY")).toBe(null);
    expect(oftenOf("")).toBe(null);
  });

  it("never ends", () => {
    expect(problemOf("FREQ=MONTHLY;COUNT=3")).toMatch(/this rule/);
    expect(problemOf("FREQ=MONTHLY;UNTIL=20271231")).toMatch(/this rule/);
  });
});

describe("a rule once its due date moves", () => {
  it.each([
    ["FREQ=MONTHLY", "2027-01-05", "2027-01-31", "FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1"],
    ["FREQ=MONTHLY;BYMONTHDAY=22", "2027-01-22", "2027-01-25", "FREQ=MONTHLY"],
    ["FREQ=MONTHLY;BYMONTHDAY=1,15", "2027-01-01", "2027-01-15", "FREQ=MONTHLY;BYMONTHDAY=1,15"],
    ["FREQ=MONTHLY;BYMONTHDAY=1,15", "2027-01-01", "2027-01-03", "FREQ=MONTHLY;BYMONTHDAY=3,17"],
    ["FREQ=MONTHLY;BYDAY=2TU", "2027-01-12", "2027-01-20", "FREQ=MONTHLY;BYDAY=3WE"],
    ["FREQ=WEEKLY", "2027-01-05", "2027-01-06", "FREQ=WEEKLY"],
    ["FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=1", "2027-03-01", "2027-04-01", "FREQ=YEARLY"],
  ])("%s, due %s, then %s, is %s", (repeat, from, to, moved) => {
    expect(repeatOnceDue(repeat, from, to)).toBe(moved);
    expect(parseRepeat(moved)).not.toBe(null);
  });

  it("stays on the last day of every month when it moves to a shorter one's", () => {
    const repeat = budgetRepeat("monthly", "2027-01-31");
    expect(repeatOnceDue(repeat, "2027-01-31", "2027-02-28")).toBe(repeat);
    const last = "FREQ=MONTHLY;BYMONTHDAY=-1";
    expect(repeatOnceDue(last, "2027-01-31", "2027-02-28")).toBe(last);
  });
});
