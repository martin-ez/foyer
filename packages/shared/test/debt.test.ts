import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  debtBalanceProblem,
  debtRateProblem,
  readBudget,
  workOutDebt as workOutItem,
} from "@foyer/shared/documents";
import {
  BudgetKind,
  type DebtStatement,
  DebtStatementSchema,
} from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { type Item, ItemSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { describe, expect, it } from "vitest";

type Debt = { amount: number; repeat: string; date: string };

const card: Debt = { amount: 250_00, repeat: "FREQ=MONTHLY;BYMONTHDAY=22", date: "2026-12-22" };
const today = "2026-12-17";

function statement(on: string, balance: number, rate?: number, setAt = 0): DebtStatement {
  return create(DebtStatementSchema, {
    ...{ id: `statement ${on} ${setAt}`, itemId: "debt", on, balance: BigInt(balance) },
    ...{ setAt: timestampFromMs(setAt), ...(rate === undefined ? {} : { rate }) },
  });
}

function itemOf({ amount, repeat, date }: Debt): Item {
  return create(ItemSchema, {
    ...{ id: "debt", parentId: "budget", repeat, when: { starts: date } },
    budget: { kind: BudgetKind.DEBT, amount: BigInt(amount) },
  });
}

function workOutDebt(debt: Debt, statements: DebtStatement[], day: string) {
  return workOutItem(itemOf(debt), statements, day);
}

function isPaidOff(debt: Debt, statements: DebtStatement[], day: string): boolean {
  const plan = { items: [itemOf(debt)], lines: [], statements };
  return readBudget("budget", plan, day).paidOff.has("debt");
}

describe("a Debt", () => {
  it("pays a monthly debt off, a month's interest at a time", () => {
    const worked = workOutDebt(card, [statement("2026-12-01", 8_400_00, 1990)], today);

    expect(worked).toEqual({
      balance: 8_400_00,
      thisMonth: { payment: 250_00, interest: 139_30 },
      payoff: { kind: "paid-off", month: "2031-01", interest: 3_983_04 },
    });
  });

  it("takes off the payments due since the statement, ticked or not, and only those", () => {
    const later = { ...card, date: "2027-03-22" };
    const worked = workOutDebt(later, [statement("2026-10-22", 8_400_00, 1990)], today);

    expect(worked?.balance).toBe(8_400_00 + 139_30 - 250_00);
    expect(worked?.thisMonth).toEqual({ payment: 250_00, interest: 137_46 });
  });

  it("counts the interest left from the day on, and none once paid off", () => {
    const small = statement("2026-12-01", 600_00, 1200);
    const worked = workOutDebt(card, [small], today);
    expect(worked?.payoff).toEqual({
      kind: "paid-off",
      month: "2027-02",
      interest: 6_00 + 3_56 + 1_10,
    });

    const after = workOutDebt(card, [small], "2027-03-10");
    expect(after).toEqual({
      balance: 0,
      thisMonth: null,
      payoff: { kind: "paid-off", month: "2027-02", interest: 0 },
    });
  });

  it("reads a debt with nothing owed as paid off in its statement's month", () => {
    expect(workOutDebt(card, [statement("2026-11-30", 0, 1990)], today)).toEqual({
      balance: 0,
      thisMonth: null,
      payoff: { kind: "paid-off", month: "2026-11", interest: 0 },
    });
  });

  it("works out from the latest statement on or before the day, so a new one replaces the plan", () => {
    const first = statement("2026-10-01", 9_000_00, 1990);
    const corrected = statement("2026-12-01", 8_400_00, 1990);

    expect(workOutDebt(card, [corrected, first], today)).toEqual(
      workOutDebt(card, [corrected], today),
    );
    expect(workOutDebt(card, [first, corrected], "2026-11-30")?.balance).toBe(
      workOutDebt(card, [first], "2026-11-30")?.balance,
    );
  });

  it("works out a draft or an earlier plan as of its day, leaving out later statements", () => {
    const later = statement("2027-01-01", 100_00, 1990);
    const now = statement("2026-12-01", 8_400_00, 1990);

    expect(workOutDebt(card, [now, later], today)).toEqual(workOutDebt(card, [now], today));
  });

  it("keeps the rate of the statement before when a statement gives none", () => {
    const rated = statement("2026-11-01", 9_000_00, 1990);
    const unrated = statement("2026-12-01", 8_400_00);

    expect(workOutDebt(card, [rated, unrated], today)).toEqual(
      workOutDebt(card, [statement("2026-12-01", 8_400_00, 1990)], today),
    );
  });

  it("changes the rate from a statement's day", () => {
    const before = statement("2026-11-01", 8_400_00, 1990);
    const raised = statement("2026-12-01", 8_400_00, 2490);
    const worked = workOutDebt(card, [before, raised], today);

    expect(worked?.thisMonth).toEqual({ payment: 250_00, interest: 174_30 });
    expect(worked?.payoff).toMatchObject({ kind: "paid-off", month: "2031-10" });
    const ahead = workOutDebt(card, [before, raised], "2026-11-30");
    expect(ahead?.thisMonth).toEqual({ payment: 250_00, interest: 139_30 });
  });

  it("counts the later of two statements on the same day", () => {
    const morning = statement("2026-12-01", 9_000_00, 1990, 1_000);
    const evening = statement("2026-12-01", 8_400_00, 1990, 2_000);

    expect(workOutDebt(card, [evening, morning], today)?.balance).toBe(8_400_00);
  });

  it("says a debt is never paid off when its payment doesn't cover the interest", () => {
    const short = { ...card, amount: 120_00 };
    const worked = workOutDebt(short, [statement("2026-11-01", 8_400_00, 1990)], today);

    expect(worked).toEqual({
      balance: 8_400_00 + 139_30 - 120_00,
      thisMonth: { payment: 120_00, interest: 139_62 },
      payoff: { kind: "never", payment: 120_00, interest: 139_62 },
    });
  });

  it("gives up looking for the month it's paid off after a hundred years", () => {
    const slow = { ...card, amount: 1_00 };
    const worked = workOutDebt(slow, [statement("2026-12-01", 10_000_00, 0)], today);

    expect(worked?.payoff).toEqual({ kind: "not-within", years: 100 });
  });

  it("spreads the interest over payments that come more or less often than monthly", () => {
    const weekly = { amount: 60_00, repeat: "FREQ=WEEKLY", date: "2026-12-21" };
    const quarterly = { amount: 750_00, repeat: "FREQ=MONTHLY;INTERVAL=3", date: "2027-01-22" };
    const owed = [statement("2026-12-01", 5_200_00, 1200)];

    expect(workOutDebt(weekly, owed, "2026-12-01")?.thisMonth).toEqual({
      payment: 4 * 60_00,
      interest: 12_00 + 11_89 + 11_78 + 11_67,
    });
    expect(workOutDebt(quarterly, owed, "2027-01-01")?.thisMonth).toEqual({
      payment: 750_00,
      interest: 156_00,
    });
    expect(workOutDebt(quarterly, owed, "2027-02-01")?.thisMonth).toBeNull();
  });

  it("counts the payments a rule had before the due date, however often it comes", () => {
    const owed = [statement("2026-01-01", 1_200_00, 0)];
    const yearly = { amount: 500_00, repeat: "FREQ=YEARLY", date: "2027-03-01" };
    const twice = { amount: 100_00, repeat: "FREQ=MONTHLY;BYMONTHDAY=1,15", date: "2027-01-01" };
    const lastFriday = { amount: 100_00, repeat: "FREQ=MONTHLY;BYDAY=-1FR", date: "2027-01-29" };

    expect(workOutDebt(yearly, owed, today)?.balance).toBe(1_200_00 - 500_00);
    expect(workOutDebt(twice, owed, today)?.balance).toBe(0);
    expect(workOutDebt(twice, owed, today)?.payoff).toMatchObject({ month: "2026-07" });
    expect(workOutDebt(lastFriday, owed, today)?.balance).toBe(1_200_00 - 11 * 100_00);
  });

  it("works out nothing without a statement on or before the day, or a rate", () => {
    expect(workOutDebt(card, [], today)).toBeNull();
    expect(workOutDebt(card, [statement("2026-12-20", 8_400_00, 1990)], today)).toBeNull();
    expect(workOutDebt(card, [statement("2026-12-01", 8_400_00)], today)).toBeNull();
  });

  it("works out nothing for a rule or due date it can't count", () => {
    const owed = [statement("2026-12-01", 8_400_00, 1990)];

    expect(workOutDebt({ ...card, repeat: "FREQ=DAILY" }, owed, today)).toBeNull();
    expect(workOutDebt({ ...card, repeat: "" }, owed, today)).toBeNull();
    expect(workOutDebt({ ...card, date: "" }, owed, today)).toBeNull();
  });
});

describe("a Debt paid off before a month", () => {
  const owed = [statement("2026-11-01", 400_00, 0)];

  it("is paid off before a month that comes after its last payment's", () => {
    expect(workOutDebt(card, owed, "2027-01-05")?.payoff).toMatchObject({ month: "2026-12" });
    expect(isPaidOff(card, owed, "2027-01-05")).toBe(true);
    expect(isPaidOff(card, [statement("2026-11-30", 0, 1990)], today)).toBe(true);
  });

  it("isn't paid off before the month of its last payment, or one before it", () => {
    expect(isPaidOff(card, owed, "2026-12-31")).toBe(false);
    expect(isPaidOff(card, owed, "2026-12-01")).toBe(false);
    expect(isPaidOff(card, owed, "2026-11-10")).toBe(false);
  });

  it("isn't paid off when its payments never cover the interest", () => {
    const slow = { ...card, amount: 100_00 };
    expect(isPaidOff(slow, [statement("2026-11-01", 10_000_00, 1990)], "2040-01-01")).toBe(false);
  });

  it("isn't paid off before anything can be worked out", () => {
    expect(isPaidOff(card, [], "2027-01-05")).toBe(false);
    expect(isPaidOff(card, [statement("2026-11-01", 0)], "2027-01-05")).toBe(false);
  });
});

describe("debtBalanceProblem", () => {
  it("takes whole minor units from nothing up to the largest amount", () => {
    expect(debtBalanceProblem(0)).toBeNull();
    expect(debtBalanceProblem(10_000_000_000_000n)).toBeNull();
    expect(debtBalanceProblem(-1)).toBe("A balance can't be less than nothing.");
    expect(debtBalanceProblem(10_000_000_000_001)).toBe("A balance can't be that large.");
  });
});

describe("debtRateProblem", () => {
  it("takes whole hundredths of a percent from nothing up to 1,000%", () => {
    expect(debtRateProblem(0)).toBeNull();
    expect(debtRateProblem(100_000)).toBeNull();
    expect(debtRateProblem(-1)).toBe("A rate can't be less than nothing.");
    expect(debtRateProblem(19.9)).toBe("A rate can't be less than nothing.");
    expect(debtRateProblem(100_001)).toBe("A rate can't be more than 1,000% a year.");
  });
});
