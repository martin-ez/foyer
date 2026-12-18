import {
  budgetAmountProblem,
  budgetKindName,
  budgetKindNamed,
  budgetKinds,
  budgetRepeatProblem,
  budgetSums,
  canBePaidByHand,
  hasDueDate,
  monthlyAmount,
} from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { describe, expect, it } from "vitest";

describe("monthlyAmount", () => {
  it("is the amount itself for an item that comes monthly", () => {
    expect(monthlyAmount(85_00, "FREQ=MONTHLY")).toBe(85_00);
    expect(monthlyAmount(85_00, "FREQ=MONTHLY;BYMONTHDAY=22")).toBe(85_00);
    expect(monthlyAmount(85_00n, "FREQ=MONTHLY;BYDAY=-1FR")).toBe(85_00);
  });

  it("counts 52 weeks in a year, divided by 12", () => {
    expect(monthlyAmount(100_00, "FREQ=WEEKLY")).toBe(433_33);
    expect(monthlyAmount(1_200_00, "FREQ=WEEKLY;INTERVAL=2")).toBe(2_600_00);
    expect(monthlyAmount(300_00, "FREQ=WEEKLY;INTERVAL=4")).toBe(325_00);
  });

  it("doubles an amount that comes twice a month", () => {
    expect(monthlyAmount(1_500_00, "FREQ=MONTHLY;BYMONTHDAY=1,15")).toBe(3_000_00);
    expect(monthlyAmount(1_500_00, "FREQ=MONTHLY;BYMONTHDAY=15,-1")).toBe(3_000_00);
  });

  it("spreads an amount that comes every few months over them", () => {
    expect(monthlyAmount(300_00, "FREQ=MONTHLY;INTERVAL=3")).toBe(100_00);
    expect(monthlyAmount(600_00, "FREQ=MONTHLY;INTERVAL=6")).toBe(100_00);
  });

  it("spreads a yearly amount over its 12 months", () => {
    expect(monthlyAmount(1_200_00, "FREQ=YEARLY")).toBe(100_00);
    expect(monthlyAmount(1_200_00, "FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=1")).toBe(100_00);
  });

  it("rounds to a whole minor unit, half up", () => {
    expect(monthlyAmount(1, "FREQ=YEARLY")).toBe(0);
    expect(monthlyAmount(6, "FREQ=YEARLY")).toBe(1);
    expect(monthlyAmount(5, "FREQ=MONTHLY;INTERVAL=2")).toBe(3);
    expect(monthlyAmount(100, "FREQ=MONTHLY;INTERVAL=3")).toBe(33);
    expect(monthlyAmount(1, "FREQ=WEEKLY")).toBe(4);
  });

  it("stays exact for the largest amount", () => {
    expect(monthlyAmount(10_000_000_000_000, "FREQ=WEEKLY")).toBe(43_333_333_333_333);
  });

  it("can't count a rule a budget item can't have", () => {
    expect(monthlyAmount(100, "FREQ=DAILY")).toBeNull();
    expect(monthlyAmount(100, "FREQ=MONTHLY;COUNT=2")).toBeNull();
  });
});

describe("budgetSums", () => {
  it("adds up each kind's monthly amounts, and everything that goes out", () => {
    const sums = budgetSums([
      { budgetKind: "income", amount: 4_008_00, repeat: "FREQ=MONTHLY" },
      { budgetKind: "income", amount: 1_600_00, repeat: "FREQ=MONTHLY;BYMONTHDAY=1,15" },
      { budgetKind: "expense", amount: 2_100_00, repeat: "FREQ=MONTHLY" },
      { budgetKind: "expense", amount: 360_00, repeat: "FREQ=MONTHLY;INTERVAL=3" },
      { budgetKind: "debt", amount: 250_00, repeat: "FREQ=MONTHLY" },
      { budgetKind: "subscription", amount: 120_00, repeat: "FREQ=YEARLY" },
      { budgetKind: "budget", amount: 600_00n, repeat: "FREQ=MONTHLY" },
    ]);
    expect(sums).toEqual({
      income: 7_208_00,
      expense: 2_220_00,
      debt: 250_00,
      subscription: 10_00,
      budget: 600_00,
      out: 3_080_00,
    });
  });

  it("counts a Debt paid off before the month as nothing, and only a Debt", () => {
    const sums = budgetSums([
      { budgetKind: "income", amount: 4_000_00, repeat: "FREQ=MONTHLY" },
      { budgetKind: "debt", amount: 250_00, repeat: "FREQ=MONTHLY", paidOff: true },
      { budgetKind: "debt", amount: 120_00, repeat: "FREQ=MONTHLY", paidOff: false },
      { budgetKind: "expense", amount: 900_00, repeat: "FREQ=MONTHLY", paidOff: true },
    ]);
    expect(sums).toMatchObject({ debt: 120_00, expense: 900_00, out: 1_020_00 });
  });

  it("is nothing for an empty budget", () => {
    expect(budgetSums([])).toEqual({
      income: 0,
      expense: 0,
      debt: 0,
      subscription: 0,
      budget: 0,
      out: 0,
    });
  });
});

describe("budgetRepeatProblem", () => {
  it("takes what capture offers for everything but a Budget", () => {
    const taken = [
      "FREQ=WEEKLY",
      "FREQ=WEEKLY;INTERVAL=2",
      "FREQ=WEEKLY;INTERVAL=52",
      "FREQ=MONTHLY",
      "FREQ=MONTHLY;BYMONTHDAY=22",
      "FREQ=MONTHLY;BYMONTHDAY=1,15",
      "FREQ=MONTHLY;INTERVAL=3",
      "FREQ=MONTHLY;INTERVAL=12",
      "FREQ=YEARLY",
      "FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=1",
    ];
    for (const kind of ["income", "expense", "debt", "subscription"] as const) {
      for (const rule of taken) expect(budgetRepeatProblem(kind, rule), rule).toBeNull();
    }
  });

  it("refuses anything more often than weekly or less often than yearly", () => {
    const refused = [
      "FREQ=DAILY",
      "FREQ=DAILY;INTERVAL=7",
      "FREQ=WEEKLY;INTERVAL=53",
      "FREQ=MONTHLY;INTERVAL=13",
      "FREQ=YEARLY;INTERVAL=2",
    ];
    for (const rule of refused) expect(budgetRepeatProblem("expense", rule), rule).not.toBeNull();
  });

  it("refuses weekly days, twice a month every few months, and rules Foyer can't read", () => {
    const refused = [
      "FREQ=WEEKLY;BYDAY=MO",
      "FREQ=WEEKLY;BYDAY=MO,TH",
      "FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=1,15",
      "FREQ=MONTHLY;COUNT=3",
      "",
    ];
    for (const rule of refused) expect(budgetRepeatProblem("debt", rule), rule).not.toBeNull();
  });

  it("takes only a plain monthly rule for a Budget", () => {
    expect(budgetRepeatProblem("budget", "FREQ=MONTHLY")).toBeNull();
    expect(budgetRepeatProblem("budget", "freq=monthly;interval=1")).toBeNull();
    for (const rule of ["FREQ=WEEKLY", "FREQ=MONTHLY;BYMONTHDAY=1", "FREQ=YEARLY"]) {
      expect(budgetRepeatProblem("budget", rule), rule).toBe("A Budget always comes monthly.");
    }
  });
});

describe("budgetAmountProblem", () => {
  it("takes whole amounts above nothing, up to the limit", () => {
    expect(budgetAmountProblem(1)).toBeNull();
    expect(budgetAmountProblem(10_000_000_000_000n)).toBeNull();
  });

  it("refuses nothing, less than nothing, parts of a unit and too much", () => {
    for (const amount of [0, -1, 0.5, 10_000_000_000_001, 0n, -5n]) {
      expect(budgetAmountProblem(amount), String(amount)).not.toBeNull();
    }
  });
});

describe("the kinds of budget item", () => {
  it("are listed in the order the list shows them, and map to and from the contract", () => {
    expect(budgetKinds).toEqual(["income", "expense", "debt", "subscription", "budget"]);
    for (const name of budgetKinds) expect(budgetKindName(budgetKindNamed(name))).toBe(name);
    expect(budgetKindName(BudgetKind.UNSPECIFIED)).toBeNull();
  });

  it("are paid by hand and have a due date but for Income and a Budget", () => {
    expect(budgetKinds.filter(canBePaidByHand)).toEqual(["expense", "debt", "subscription"]);
    expect(budgetKinds.filter(hasDueDate)).toEqual(["income", "expense", "debt", "subscription"]);
  });
});
