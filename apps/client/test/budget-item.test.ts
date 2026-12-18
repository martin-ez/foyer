import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { DebtStatementSchema } from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import { describe, expect, it } from "vitest";
import {
  amountAsTyped,
  askDeleting,
  type BudgetItemFields,
  balanceOn,
  comesMonthly,
  debtRows,
  describeDue,
  describeHowOften,
  describeRate,
  dueOncePaidByHand,
  howOftenChoices,
  howOftenOf,
  howOftenOn,
  lastStatement,
  latestRate,
  latestStatement,
  nextDue,
  parseAmount,
  parseRate,
  paymentRows,
  rateAsTyped,
  statementsOf,
  twiceAMonth,
} from "../src/budget/budget-item";

const locale = "en-GB";
const today = "2026-12-18";

const card: BudgetItemFields = {
  kind: "debt",
  amount: 25_000n,
  repeat: "FREQ=MONTHLY",
  date: "2026-12-22",
  paidByHand: true,
};

function statement(on: string, balance: number, rate?: number, setAt = 0, id = `s-${on}`) {
  return { id, on, balance, rate, setAt };
}

describe("paymentRows", () => {
  it("gives a debt's amount, how often, next due and who pays it, each changed by tapping it", () => {
    const { name, rows } = paymentRows(card, "USD", today, locale);

    expect(name).toBe("Payment");
    expect(rows).toEqual([
      { label: "Amount", value: "$250", changes: "amount" },
      { label: "How often", value: "Every month, on the 22nd", changes: "repeat" },
      { label: "Next due", value: "Tue 22 Dec", changes: "date", unset: false },
      { label: "Paid", value: "By hand", changes: "paid" },
    ]);
  });

  it("gives when a bill paid automatically is next due from today, and one paid by hand until it's ticked", () => {
    const automatic = { ...card, date: "2026-11-22", paidByHand: false };
    expect(nextDue(automatic, today)).toBe("2026-12-22");
    expect(nextDue({ ...automatic, date: "2026-12-18" }, today)).toBe("2026-12-18");
    expect(nextDue({ ...automatic, date: "2027-01-05" }, today)).toBe("2027-01-05");
    expect(nextDue({ ...automatic, paidByHand: true }, today)).toBe("2026-11-22");
    expect(nextDue({ ...automatic, date: "" }, today)).toBe("");
    const rows = paymentRows(automatic, "USD", today, locale).rows;
    expect(rows.find(({ label }) => label === "Next due")?.value).toBe("Tue 22 Dec");
  });

  it("gives the next due date a bill paid automatically takes once it's paid by hand, only when its date has passed", () => {
    const automatic = { ...card, date: "2026-11-22", paidByHand: false };
    expect(dueOncePaidByHand(automatic, today)).toBe("2026-12-22");
    expect(dueOncePaidByHand({ ...automatic, date: "2026-12-18" }, today)).toBeNull();
    expect(dueOncePaidByHand({ ...automatic, date: "2027-01-05" }, today)).toBeNull();
    expect(dueOncePaidByHand({ ...automatic, paidByHand: true }, today)).toBeNull();
  });

  it("calls Income's section Pay, with no line for who pays it", () => {
    const { name, rows } = paymentRows({ ...card, kind: "income" }, "USD", today, locale);

    expect(name).toBe("Pay");
    expect(rows.map(({ label }) => label)).toEqual(["Amount", "How often", "Next due"]);
  });

  it("gives a Budget only its amount and that it comes every month, which isn't changed there", () => {
    const budget = { ...card, kind: "budget" as const, date: "", paidByHand: false };

    expect(paymentRows(budget, "USD", today, locale).rows).toEqual([
      { label: "Amount", value: "$250", changes: "amount" },
      { label: "How often", value: "Every month", changes: null },
    ]);
  });

  it("adds what an item comes to in a month when it doesn't come once a month", () => {
    const weekly = { ...card, kind: "expense" as const, repeat: "FREQ=WEEKLY", amount: 12_000n };

    expect(paymentRows(weekly, "USD", today, locale).rows.at(-1)).toEqual({
      label: "In a month",
      value: "$520",
      changes: null,
    });
    expect(paymentRows(card, "USD", today, locale).rows.map(({ label }) => label)).not.toContain(
      "In a month",
    );
  });

  it("says a paid automatically item is", () => {
    const automatic = { ...card, paidByHand: false };
    const paid = paymentRows(automatic, "USD", today, locale).rows.find(
      ({ label }) => label === "Paid",
    );

    expect(paid?.value).toBe("Automatically");
  });
});

describe("debtRows", () => {
  it("says nothing is set, and works nothing out, before a debt has a statement", () => {
    const { balance, workedOut } = debtRows(card, [], "USD", today, locale);

    expect(balance.rows).toEqual([
      { label: "Balance", value: "Not set", changes: "balance", unset: true },
      { label: "Yearly rate", value: "Not set", changes: "rate", unset: true },
    ]);
    expect(workedOut.rows).toEqual([]);
  });

  it("gives the balance on its statement's day and the rate, and works out today's balance, when it's paid off, the interest to pay and this month's interest", () => {
    const statements = [statement("2026-12-01", 840_000, 1990)];

    const { balance, workedOut } = debtRows(card, statements, "USD", today, locale);

    expect(balance.rows.map(({ value }) => value)).toEqual(["$8,400 on Tue 1 Dec", "19.9%"]);
    expect(workedOut.name).toBe("Worked out");
    expect(workedOut.rows.map(({ label }) => label)).toEqual([
      "Balance today",
      "Paid off",
      "Interest to pay",
      "This month",
    ]);
    expect(workedOut.rows[0]?.value).toBe("$8,400");
    expect(workedOut.rows[1]?.value).toMatch(/^[A-Z][a-z]{2,3} 20\d\d$/);
    expect(workedOut.rows[2]?.value).toMatch(/^\$[\d,]+$/);
    expect(workedOut.rows[3]?.value).toBe("$139 of the $250 is interest");
    expect(workedOut.rows.every(({ changes }) => changes === null)).toBe(true);
  });

  it("says in red that a debt is never paid off when its payment doesn't cover its interest", () => {
    const statements = [statement("2026-12-01", 840_000, 1990)];
    const small = { ...card, amount: 12_000n };

    const paidOff = debtRows(small, statements, "USD", today, locale).workedOut.rows.find(
      ({ label }) => label === "Paid off",
    );

    expect(paidOff).toMatchObject({
      value: "Never: $120 doesn’t cover the $139 of interest",
      alert: true,
    });
  });

  it("says a debt with nothing left is paid off", () => {
    const statements = [statement("2026-12-01", 0, 1990)];

    const rows = debtRows(card, statements, "USD", today, locale).workedOut.rows;

    expect(rows.map(({ label, value }) => [label, value])).toEqual([
      ["Balance today", "$0"],
      ["Paid off", "Paid off"],
    ]);
  });
});

describe("statementsOf", () => {
  it("reads a debt's own statements, with when each was set", () => {
    const set = create(DebtStatementSchema, {
      id: "a",
      itemId: "card",
      on: "2026-12-01",
      balance: 840_000n,
      rate: 1990,
      setAt: timestampFromMs(5_000),
    });
    const other = create(DebtStatementSchema, { id: "b", itemId: "loan", on: "2026-12-01" });

    expect(statementsOf("card", [set, other])).toEqual([
      { id: "a", on: "2026-12-01", balance: 840_000n, rate: 1990, setAt: 5_000 },
    ]);
  });
});

const dated = [
  statement("2026-12-01", 840_000, 1990),
  statement("2026-12-10", 820_000, undefined, 1, "later"),
  statement("2026-12-10", 810_000, undefined, 2, "last"),
  statement("2027-01-01", 700_000, 2490),
];

describe("latestStatement and latestRate", () => {
  const statements = dated;

  it("count the latest on or before the day, of the same day the one set last", () => {
    expect(latestStatement(statements, today)?.id).toBe("last");
    expect(latestRate(statements, today)).toBe(1990);
  });

  it("count the earliest when all are after the day", () => {
    expect(latestStatement(statements, "2026-11-01")?.id).toBe("s-2026-12-01");
    expect(latestRate(statements, "2026-11-01")).toBe(1990);
  });
});

describe("lastStatement", () => {
  it("is the latest by its day, even after today, of the same day the one set last", () => {
    const before = dated.slice(0, 3);

    expect(lastStatement(dated)?.id).toBe("s-2027-01-01");
    expect(lastStatement(before)?.id).toBe("last");
    expect(lastStatement([])).toBeUndefined();
  });
});

describe("askDeleting", () => {
  it("names the statement, and the one the balance then comes from", () => {
    const [first, , last, ahead] = dated;
    if (!first || !last || !ahead) throw new Error("No statements");

    expect(askDeleting(dated, ahead, "USD", today, null, locale)).toEqual({
      question: "Delete the statement of $7,000 on Fri, 1 Jan 2027?",
      detail: "The balance then comes from the statement of $8,100 on Thu 10 Dec.",
    });
    expect(askDeleting([first], first, "USD", today, "Lean month", locale)).toEqual({
      question: "Delete the statement of $8,400 on Tue 1 Dec?",
      detail: "It comes out of “Lean month”. The balance and yearly rate then read Not set.",
    });
  });
});

describe("balanceOn", () => {
  it("works out what a debt owes after the payments due since its statement", () => {
    const statements = [statement("2026-12-01", 840_000, 1990)];

    expect(balanceOn(card, statements, "2026-12-01")).toBe(840_000n);
    expect(balanceOn(card, statements, "2026-12-22")).toBe(828_930n);
  });

  it("is null until a statement gives a rate", () => {
    expect(balanceOn(card, [statement("2026-12-01", 840_000)], today)).toBeNull();
  });
});

describe("how often an item comes", () => {
  it("offers every week to every year, as the capture does, each from the due date", () => {
    const rules = howOftenChoices.map(({ label, rule }) => [label, rule("2026-12-22")]);

    expect(rules).toEqual([
      ["Every week", { frequency: "weekly", interval: 1, days: [] }],
      ["Every 2 weeks", { frequency: "weekly", interval: 2, days: [] }],
      ["Twice a month", { frequency: "monthly", interval: 1, on: { days: [8, 22] } }],
      ["Every month", { frequency: "monthly", interval: 1, on: null }],
      ["Every 3 months", { frequency: "monthly", interval: 3, on: null }],
      ["Every year", { frequency: "yearly", interval: 1, on: null }],
    ]);
  });

  it("knows which choice a rule is, or none", () => {
    expect(howOftenOf("FREQ=WEEKLY;INTERVAL=2")).toBe("Every 2 weeks");
    expect(howOftenOf("FREQ=MONTHLY;BYMONTHDAY=1,15")).toBe("Twice a month");
    expect(howOftenOf("FREQ=MONTHLY")).toBe("Every month");
    expect(howOftenOf("FREQ=YEARLY")).toBe("Every year");
    expect(howOftenOf("FREQ=MONTHLY;BYDAY=-1FR")).toBeNull();
    expect(howOftenOf("FREQ=MONTHLY;INTERVAL=2")).toBeNull();
    expect(howOftenOf("FREQ=MONTHLY;INTERVAL=6")).toBeNull();
  });

  it("comes twice a month on the due day and the one two weeks from it, or the last day", () => {
    expect(twiceAMonth("2026-12-01")).toEqual({ days: [1, 15] });
    expect(twiceAMonth("2026-12-22")).toEqual({ days: [8, 22] });
    expect(twiceAMonth("2026-12-14")).toEqual({ days: [14, 28] });
    expect(twiceAMonth("2026-12-15")).toEqual({ days: [1, 15] });
    expect(twiceAMonth("2026-12-31")).toEqual({ days: [17, -1] });
  });

  it("says how often, from the rule and the due date", () => {
    expect(describeHowOften("FREQ=MONTHLY", "2026-12-22", locale)).toBe("Every month, on the 22nd");
    expect(describeHowOften("FREQ=MONTHLY;INTERVAL=3", "2026-12-01", locale)).toBe(
      "Every 3 months, on the 1st",
    );
    expect(describeHowOften("FREQ=WEEKLY;INTERVAL=2", "2026-12-22", locale)).toBe(
      "Every 2 weeks, on Tuesday",
    );
    expect(describeHowOften("FREQ=MONTHLY;BYMONTHDAY=7,22", "2026-12-22", locale)).toBe(
      "Twice a month, on the 7th and the 22nd",
    );
    expect(describeHowOften("FREQ=MONTHLY;BYMONTHDAY=14,-1", "2026-12-14", locale)).toBe(
      "Twice a month, on the 14th and the last day",
    );
    expect(describeHowOften("FREQ=MONTHLY;BYDAY=-1FR", "2026-12-25", locale)).toBe(
      "Every month, on the last Friday",
    );
    expect(describeHowOften("FREQ=YEARLY", "2026-12-22", locale)).toBe(
      "Every year, on 22 December",
    );
    expect(describeHowOften("FREQ=MONTHLY", "", locale)).toBe("Every month");
    expect(describeHowOften("", "2026-12-22", locale)).toBe("Not set");
  });
});

describe("describeDue", () => {
  it("says a day of this year without its year, and of another with it", () => {
    expect(describeDue("2026-12-22", today, locale)).toBe("Tue 22 Dec");
    expect(describeDue("2027-01-01", today, locale)).toBe("Fri, 1 Jan 2027");
  });
});

describe("amounts as typed", () => {
  it("reads an amount in minor units, with or without a symbol, commas or cents", () => {
    expect(parseAmount("250", "USD")).toEqual({ amount: 25_000n });
    expect(parseAmount("$1,234.5", "USD")).toEqual({ amount: 123_450n });
    expect(parseAmount(" 12.05 ", "USD")).toEqual({ amount: 1_205n });
    expect(parseAmount("1500", "JPY")).toEqual({ amount: 1_500n });
  });

  it("refuses what isn't an amount, too many digits after the point, and nothing", () => {
    expect(parseAmount("lots", "USD")).toHaveProperty("problem");
    expect(parseAmount("1.234", "USD")).toEqual({
      problem: "An amount has at most 2 digits after the point.",
    });
    expect(parseAmount("1.5", "JPY")).toEqual({ problem: "This currency has no smaller units." });
    expect(parseAmount("0", "USD")).toEqual({ problem: "An amount must be more than nothing." });
  });

  it("takes nothing owed as a balance", () => {
    expect(parseAmount("0", "USD", { zero: true })).toEqual({ amount: 0n });
  });

  it("writes an amount back as it would be typed", () => {
    expect(amountAsTyped(25_000n, "USD")).toBe("250");
    expect(amountAsTyped(1_205n, "USD")).toBe("12.05");
    expect(amountAsTyped(1_500n, "JPY")).toBe("1500");
  });
});

describe("rates", () => {
  it("reads a yearly rate in hundredths of a percent", () => {
    expect(parseRate("19.9")).toEqual({ rate: 1990 });
    expect(parseRate("19.99%")).toEqual({ rate: 1999 });
    expect(parseRate("0")).toEqual({ rate: 0 });
  });

  it("refuses what isn't a rate, and a rate past its limit", () => {
    expect(parseRate("high")).toHaveProperty("problem");
    expect(parseRate("19.999")).toHaveProperty("problem");
    expect(parseRate("1001")).toEqual({ problem: "A rate can't be more than 1,000% a year." });
  });

  it("says a rate as people read it", () => {
    expect(describeRate(1990, locale)).toBe("19.9%");
    expect(describeRate(2499, locale)).toBe("24.99%");
    expect(describeRate(0, locale)).toBe("0%");
  });

  it("writes a rate back as it would be typed", () => {
    expect(rateAsTyped(1990)).toBe("19.9");
    expect(rateAsTyped(2499)).toBe("24.99");
    expect(rateAsTyped(0)).toBe("0");
  });
});

describe("howOftenOn", () => {
  it("says when an item comes, from its due date where its rule doesn't say", () => {
    const due = "2026-12-21";
    expect(howOftenOn({ frequency: "weekly", interval: 2, days: [] }, due, locale)).toBe(
      "on Mondays",
    );
    expect(
      howOftenOn({ frequency: "monthly", interval: 1, on: { days: [1, 15] } }, due, locale),
    ).toBe("on the 1st and the 15th");
    expect(howOftenOn({ frequency: "monthly", interval: 3, on: null }, due, locale)).toBe(
      "on the 21st",
    );
    expect(howOftenOn({ frequency: "yearly", interval: 1, on: null }, due, locale)).toBe(
      "on 21 December",
    );
  });
});

describe("comesMonthly", () => {
  it("takes a rule that comes once every month, and no other", () => {
    expect(comesMonthly({ frequency: "monthly", interval: 1, on: null })).toBe(true);
    expect(comesMonthly({ frequency: "monthly", interval: 1, on: { day: 20 } })).toBe(true);
    expect(comesMonthly({ frequency: "monthly", interval: 1, on: { days: [1, 15] } })).toBe(false);
    expect(comesMonthly({ frequency: "monthly", interval: 3, on: null })).toBe(false);
    expect(comesMonthly({ frequency: "weekly", interval: 1, days: [] })).toBe(false);
  });
});
