import { create } from "@bufbuild/protobuf";
import { type DatedHousehold, dueBetween } from "@foyer/shared";
import {
  BudgetKind,
  type DebtStatement,
  DebtStatementSchema,
} from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  type Item,
  ItemSchema,
  RepeatFrom,
  TickSchema,
} from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { describe, expect, it } from "vitest";

const { INCOME, EXPENSE, DEBT, SUBSCRIPTION, BUDGET } = BudgetKind;
const clock = { today: "2026-12-25", timeZone: "Europe/Madrid" };
const twoWeeks = { from: "2026-12-25", to: "2027-01-08" };

const space = create(ItemSchema, { id: "budget", space: { kind: SpaceKind.BUDGET } });

const item = (
  id: string,
  kind: BudgetKind,
  amount: number,
  starts: string,
  { task = false, repeat = "FREQ=MONTHLY", position = "V" } = {},
): Item =>
  create(ItemSchema, {
    ...{ id, title: id, spaceId: "budget", parentId: "budget", task, repeat, position },
    repeatFrom: RepeatFrom.SCHEDULE,
    ...(starts ? { when: { starts } } : {}),
    budget: { kind, amount: BigInt(amount) },
  });

const statement = (itemId: string, on: string, balance: number): DebtStatement =>
  create(DebtStatementSchema, {
    id: `${itemId} ${on}`,
    itemId,
    on,
    balance: BigInt(balance),
    rate: 0,
  });

function holding(items: Item[], ticked: Record<string, string[]> = {}): DatedHousehold {
  const ticksOf = (itemId: string) =>
    (ticked[itemId] ?? []).map((occurrence) => create(TickSchema, { itemId, occurrence }));
  return {
    ...{ items, ticksOf, spaces: [] },
    item: (id) => [space, ...items].find((each) => each.id === id),
    historyOf: (id) => ({ ticked: ticked[id] ?? [] }),
    occurrenceOf: () => "",
  };
}

function due(
  budget: DatedHousehold,
  asked: { from: string; to: string; kind?: BudgetKind },
  statements: DebtStatement[] = [],
) {
  const { dates, sum } = dueBetween(budget, statements, clock, asked);
  return { on: dates.map(({ first, item: { id } }) => `${first} ${id}`), sum, dates };
}

const plan = holding([
  item("Pay", INCOME, 2400_00, "2026-12-31"),
  item("Films", SUBSCRIPTION, 12_50, "2026-11-05"),
  item("Loan", DEBT, 150_00, "2026-12-28"),
  item("Rent", EXPENSE, 980_00, "2027-01-01", { task: true, position: "h" }),
  item("Cleaning", EXPENSE, 40_00, "2026-12-28", { task: true, repeat: "FREQ=WEEKLY" }),
  item("Groceries", BUDGET, 400_00, ""),
]);

describe("what's due between two days", () => {
  it("is each time something goes out, by date and then in the Budget's order, with its sum", () => {
    expect(due(plan, twoWeeks)).toMatchObject({
      on: [
        "2026-12-28 Cleaning",
        "2026-12-28 Loan",
        "2027-01-01 Rent",
        "2027-01-04 Cleaning",
        "2027-01-05 Films",
      ],
      sum: 1222_50,
    });
  });

  it("is of one kind when that's asked for, which is how it has what comes in", () => {
    expect(due(plan, { ...twoWeeks, kind: INCOME })).toMatchObject({
      on: ["2026-12-31 Pay"],
      sum: 2400_00,
    });
    expect(due(plan, { ...twoWeeks, kind: EXPENSE }).sum).toBe(1060_00);
    expect(due(plan, { ...twoWeeks, kind: BUDGET })).toMatchObject({ on: [], sum: 0 });
  });

  it("has what's due on the same day in the order the Budget has it", () => {
    const [day, ids] = ["2026-12-28", ["Phone", "Water", "Heating"]];
    const sameDay = holding([
      item("Water", EXPENSE, 30_00, day, { position: "h" }),
      item("Phone", EXPENSE, 85_00, day, { position: "V" }),
      item("Heating", EXPENSE, 60_00, day, { position: "l" }),
    ]);
    expect(due(sameDay, twoWeeks).dates.map(({ item: { id } }) => id)).toEqual(ids);
  });

  it("has both of the days it's between", () => {
    expect(due(plan, { from: "2027-01-01", to: "2027-01-01" }).on).toEqual(["2027-01-01 Rent"]);
  });

  it("has something due at the end of a longer month on a shorter one's last day", () => {
    const repeat = "FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1";
    const phone = holding([item("Phone", EXPENSE, 30_00, "2027-01-31", { repeat })]);
    expect(due(phone, { from: "2027-01-01", to: "2027-03-31" }).on).toEqual([
      "2027-01-31 Phone",
      "2027-02-28 Phone",
      "2027-03-31 Phone",
    ]);
  });
});

describe("a bill paid by hand", () => {
  const cleaning = (starts: string) =>
    item("Cleaning", EXPENSE, 40_00, starts, { task: true, repeat: "FREQ=WEEKLY" });

  it("that's late is on the day it was due, and not on a later one instead", () => {
    const late = holding([cleaning("2026-12-21")]);
    expect(due(late, twoWeeks).on).toEqual(["2026-12-28 Cleaning", "2027-01-04 Cleaning"]);
    expect(due(late, { ...twoWeeks, from: "2026-12-20" }).on[0]).toBe("2026-12-21 Cleaning");
  });

  it("is still there with its tick on the dates it was paid for", () => {
    const paid = holding([cleaning("2026-12-28")], { Cleaning: ["2026-12-21"] });
    const { on, sum, dates } = due(paid, { from: "2026-12-20", to: "2026-12-31" });
    expect(on).toEqual(["2026-12-21 Cleaning", "2026-12-28 Cleaning"]);
    expect(dates.map(({ tick }) => tick !== null)).toEqual([true, false]);
    expect(sum).toBe(80_00);
  });
});

describe("a Debt", () => {
  const months = { from: "2026-12-25", to: "2027-03-31" };
  const loan = (task: boolean) => holding([item("Loan", DEBT, 150_00, "2027-01-10", { task })]);
  const statements = [statement("Loan", "2026-12-20", 250_00)];

  it("paid automatically isn't there after the month it's paid off in", () => {
    expect(due(loan(false), months, statements)).toMatchObject({
      on: ["2027-01-10 Loan", "2027-02-10 Loan"],
      sum: 300_00,
    });
  });

  it("paid by hand keeps coming due once it's paid off, and comes to nothing then", () => {
    const { on, sum, dates } = due(loan(true), months, statements);
    expect(on).toEqual(["2027-01-10 Loan", "2027-02-10 Loan", "2027-03-10 Loan"]);
    expect(dates.map(({ isPaidOff }) => isPaidOff)).toEqual([false, false, true]);
    expect(sum).toBe(300_00);
  });

  it("without a statement keeps coming due", () => {
    expect(due(loan(false), months).on).toHaveLength(3);
  });
});
