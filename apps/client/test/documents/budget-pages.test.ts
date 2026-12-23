import {
  change,
  changeAmount,
  changeDue,
  changeOwed,
  changePaidByHand,
} from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type BudgetNow,
  budgetOf,
  leftOf,
  outOf,
  rowFacts,
  stripOf,
  sumOfHeading,
  sumOfKind,
  typedMonthly,
} from "../../src/documents/budget/budget-now";
import { moveTo } from "../../src/documents/budget/moving";
import { sentenceOf } from "../../src/documents/budget/sentence";
import { followPages } from "../../src/documents/household/follow-pages";
import { PretendBudget, today } from "./pretend-budget";

const { INCOME, EXPENSE, DEBT, SUBSCRIPTION, BUDGET } = BudgetKind;

let device: PretendBudget;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendBudget().open();
});
afterEach(async () => {
  await device.close();
  vi.useRealTimers();
});

function now(): BudgetNow {
  const budget = budgetOf(device.view, today);
  if (!budget) throw new Error("There's no Budget.");
  return budget;
}

function itemOf(id: string): Item {
  const item = device.found(id);
  if (!item) throw new Error("There's no such item.");
  return item;
}

const deletes = (id: string) => change({ case: "delete", value: { id } });

describe("the Budget's first page", () => {
  it("has each kind's sum, its share of what goes out, and what's left", () => {
    device.item(INCOME, "Salary", 3000_00);
    device.item(EXPENSE, "Rent", 1500_00);
    device.item(EXPENSE, "Insurance", 1200_00, "yearly");
    device.item(SUBSCRIPTION, "Music", 12_00);

    expect(sumOfKind(now(), INCOME)).toEqual({ now: "$3,000", was: null, share: "" });
    expect(sumOfKind(now(), EXPENSE)).toEqual({ now: "$1,600", was: null, share: "99%" });
    expect(sumOfKind(now(), SUBSCRIPTION)).toMatchObject({ now: "$12", share: "under 1%" });
    expect(sumOfKind(now(), BUDGET)).toMatchObject({ now: "$0", share: "" });
    expect(leftOf(now())).toEqual({
      ...{ now: "$1,388", was: null },
      ...{ rest: "left each month", isOver: false },
    });
    expect(stripOf(now()).parts.map(({ says }) => says)).toEqual([
      "Expenses, $1,600 a month",
      "Subscriptions, $12 a month",
    ]);
  });

  it("says by how much too much goes out", () => {
    device.item(INCOME, "Salary", 1000_00);
    device.item(EXPENSE, "Rent", 1500_00);

    expect(leftOf(now())).toMatchObject({ now: "$500", rest: "over each month", isOver: true });
    expect(stripOf(now()).incomeEnds).toBeCloseTo(2 / 3);
  });

  it("says nothing is left when it comes out even, and nothing at all before there's any", () => {
    expect(leftOf(now())).toBeNull();
    device.item(INCOME, "Salary", 1000_00);
    device.item(EXPENSE, "Rent", 1000_00);

    expect(leftOf(now())).toMatchObject({ now: "Nothing", rest: "left each month" });
  });

  it("shows a draft's amounts beside the plan's", () => {
    device.item(INCOME, "Salary", 1000_00);
    const rent = device.item(EXPENSE, "Rent", 900_00);
    device.draft();
    device.make(...changeAmount(rent, 1100_00));

    expect(sumOfKind(now(), EXPENSE)).toMatchObject({ now: "$1,100", was: "$900" });
    expect(leftOf(now())).toMatchObject({ now: "$100", was: "$100", isOver: true });
    expect(outOf(now())).toEqual({ now: "$1,100", was: "$900" });
  });

  it("has no sum or bar on a heading of yours", () => {
    const housing = device.heading(EXPENSE, "Housing");
    device.item(EXPENSE, "Rent", 900_00);

    expect(rowFacts(now(), housing, "budget")).toMatchObject({ is: "heading", amount: null });
  });
});

describe("a kind's page", () => {
  it("has a bar for each heading and each line outside one, where the last one ended", () => {
    const phone = device.item(EXPENSE, "Phone", 100_00);
    const housing = device.heading(EXPENSE, "Housing");
    const rent = device.item(EXPENSE, "Rent", 250_00);
    device.item(EXPENSE, "Water", 50_00);
    const facts = (id: string) => rowFacts(now(), id, "expenses");

    expect(facts(phone)?.bar).toEqual({ start: 0, share: 0.25, says: "25%" });
    expect(facts(housing)).toMatchObject({
      amount: { now: "$300" },
      bar: { start: 0.25, share: 0.75, says: "75%" },
    });
    expect(facts(rent)).toMatchObject({ amount: { now: "$250" }, bar: null });
    expect(sumOfHeading(now(), housing).now).toBe("$300");
    expect(device.names(housing)).toEqual(["Rent", "Water"]);
    expect(rowFacts(now(), rent, housing)?.bar?.share).toBeCloseTo(5 / 6);
  });

  it("has no bar on its only part", () => {
    const phone = device.item(EXPENSE, "Phone", 100_00);

    expect(rowFacts(now(), phone, "expenses")).toMatchObject({ bar: null, hasBars: false });
  });

  it("keeps a heading a draft empties, with what the draft takes out", () => {
    const housing = device.heading(EXPENSE, "Housing");
    const rent = device.item(EXPENSE, "Rent", 250_00);
    device.draft();
    device.make(deletes(rent));

    expect(rowFacts(now(), housing, "expenses")?.amount).toMatchObject({ now: "$0", was: "$250" });
    expect(rowFacts(now(), rent, "expenses")).toMatchObject({
      isRemoved: true,
      amount: { now: "$250", was: null },
    });
  });

  it("shows what a draft adds as added, and what it moves as moved", () => {
    const gym = device.item(SUBSCRIPTION, "Gym", 36_99);
    device.draft();
    const dentist = device.item(EXPENSE, "Dentist", 40_00);
    moveTo(device.household, device.editor, gym, BUDGET);

    expect(rowFacts(now(), dentist, "budget")).toMatchObject({ isAdded: true, from: null });
    expect(rowFacts(now(), gym, "budget")).toMatchObject({
      ...{ isAdded: false, isNew: false },
      ...{ kind: BUDGET, from: "Subscriptions" },
    });
  });

  it("shows a name a draft changes as new", () => {
    const phone = device.item(EXPENSE, "Phone", 85_00);
    device.draft();
    const value = { itemId: phone, title: "Mobile", keptAsId: "" };
    device.make(change({ case: "itemSetTitle", value }));

    expect(rowFacts(now(), phone, "budget")).toMatchObject({ name: "Mobile", isNew: true });
  });

  it("says what an amount typed after a name comes to in a month", () => {
    const water = device.item(EXPENSE, "Water", 0, "quarterly");
    const phone = device.item(EXPENSE, "Phone", 85_00);

    expect(typedMonthly(device.view, water, "Water 90")).toBe("$30");
    expect(typedMonthly(device.view, water, "Water")).toBeNull();
    expect(typedMonthly(device.view, phone, "Phone 4")).toBeNull();
  });
});

describe("a heading's page", () => {
  it("closes once its heading is deleted", () => {
    const housing = device.heading(EXPENSE, "Housing");
    device.places.open("expenses", "row");
    device.places.open(housing, "row");
    const stop = followPages(device.household, device.places, device.opened);
    expect(device.places.place.get().trail.at(-1)?.id).toBe(housing);
    device.make(deletes(housing));

    expect(device.places.place.get().trail.at(-1)?.id).toBe("expenses");
    stop();
  });
});

describe("the sentence of a budget item", () => {
  const sentence = (id: string, isPaid = false) =>
    sentenceOf(device.view, itemOf(id), { today, isPaid });

  it("says how much, how often, when it's due and how it's paid", () => {
    const water = device.item(EXPENSE, "Water", 45_00, "quarterly");

    expect(sentence(water)).toMatchObject({
      amount: { now: "$45", was: null },
      often: { words: "every 3 months", isFixed: false },
      due: { words: "Fri 1 Jan", after: "next due" },
      paid: { words: "paid automatically" },
      kind: { name: "Expenses" },
      monthly: "That’s $15 a month.",
      debt: null,
    });
  });

  it("says a bill is due today, was due, or is paid until its next date", () => {
    const rent = device.item(EXPENSE, "Rent", 900_00);
    const due = (day: string) => {
      device.make(...changePaidByHand(itemOf(rent), true, today));
      device.make(...changeDue(itemOf(rent), day, today));
    };
    due(today);
    expect(sentence(rent).due).toMatchObject({ words: "today", after: "next due" });
    due("2026-12-20");
    expect(sentence(rent).due).toMatchObject({ words: "Sun 20 Dec", after: "was due" });
    due("2027-01-20");
    expect(sentence(rent, true).due).toMatchObject({ after: "paid, next due" });
  });

  it("leaves out how income is paid, and a Budget's due date", () => {
    const salary = device.item(INCOME, "Salary", 3000_00);
    const groceries = device.item(BUDGET, "Groceries", 650_00);

    expect(sentence(salary)).toMatchObject({ paid: null, due: { after: "next" } });
    expect(sentence(groceries)).toMatchObject({
      ...{ paid: null, due: null },
      often: { words: "a month", isFixed: true },
    });
  });

  it("marks what an open draft changes", () => {
    const phone = device.item(EXPENSE, "Phone", 85_00);
    device.draft();
    device.make(...changeAmount(phone, 60_00));
    device.make(...changePaidByHand(itemOf(phone), true, today));

    expect(sentence(phone)).toMatchObject({
      amount: { now: "$60", was: "$85", isNew: true },
      ...{ often: { isNew: false }, paid: { words: "paid by hand", isNew: true } },
    });
  });

  it("says what a Debt owes, and when it's paid off", () => {
    const card = device.item(DEBT, "Credit card", 250_00);
    expect(sentence(card).debt).toEqual({ owes: null, rate: null, statement: "", ends: "" });

    const says = (owed: { balance: number; rate: number }) => {
      const statements = device.view.rows.debtStatement.values();
      device.make(...changeOwed(itemOf(card), statements, owed, today).changes);
      return sentence(card).debt;
    };
    expect(says({ balance: 1000_00, rate: 0 })).toEqual({
      owes: { words: "$1,000", isNew: false },
      rate: { words: "0%", isNew: false },
      ...{ statement: "22 December", ends: "Paid off in April 2027." },
    });
    expect(says({ balance: 90000_00, rate: 20_00 })?.ends).toMatch(/never pay it off/);
    expect(says({ balance: 0, rate: 20_00 })?.ends).toBe("Paid off.");
  });
});
