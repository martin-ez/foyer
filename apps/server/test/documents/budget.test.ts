import { reset } from "cloudflare:test";
import { newId } from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type ChangeInit,
  change,
  checkDevices,
  type Device,
  itemCreate,
  join,
  lineCreate,
} from "./device";

const inBudget = "Only budget items, and lines in their documents, go in the Budget.";
const notBudgetItem = "That isn't a budget item.";
const minute = 60 * 1000;

let alex: Device;
let sam: Device;
let budget: string;

beforeEach(async () => {
  alex = await join("Alex");
  sam = await join("Sam");
  budget = alex.space(SpaceKind.BUDGET);
});

afterEach(async () => {
  await checkDevices();
  await reset();
});

const syncBoth = () => Promise.all([alex.sync(), sam.sync()]);

const monthly = { repeat: "FREQ=MONTHLY", repeatFrom: RepeatFrom.SCHEDULE };

function budgetItem(
  id: string,
  kind: BudgetKind,
  values: { title?: string; amount?: bigint; task?: boolean; repeat?: string; due?: string } = {},
): ChangeInit {
  const { amount = 100_00n, due = "2027-01-15", ...rest } = values;
  return itemCreate(id, budget, {
    ...monthly,
    ...(due === "" ? {} : { when: { starts: due } }),
    budget: { kind, amount },
    ...rest,
  });
}

describe("a budget item", () => {
  it("shows its kind, amount, due date and rule to everyone", async () => {
    const [rent, food] = [newId(), newId()];

    expect(
      await alex.make(
        budgetItem(rent, BudgetKind.EXPENSE, { title: "Rent", amount: 900_00n, task: true }),
        budgetItem(food, BudgetKind.BUDGET, { title: "Groceries", amount: 0n, due: "" }),
      ),
    ).toEqual([null, null]);

    await sam.sync();
    expect(sam.items.get(rent)).toMatchObject({
      title: "Rent",
      parentId: budget,
      task: true,
      when: { starts: "2027-01-15" },
      ...monthly,
      budget: { kind: BudgetKind.EXPENSE, amount: 900_00n },
    });
    expect(sam.items.get(food)?.budget).toMatchObject({ kind: BudgetKind.BUDGET, amount: 0n });
    expect(sam.rowsOf(budget)).toEqual([rent, food]);
  });

  it("refuses what the Budget can't hold", async () => {
    const [rent, food] = [newId(), newId()];
    await alex.make(
      budgetItem(rent, BudgetKind.EXPENSE),
      budgetItem(food, BudgetKind.BUDGET, { due: "" }),
    );

    expect(
      await alex.make(
        budgetItem(newId(), BudgetKind.UNSPECIFIED),
        budgetItem(newId(), BudgetKind.INCOME, { task: true }),
        budgetItem(newId(), BudgetKind.DEBT, { due: "" }),
        budgetItem(newId(), BudgetKind.EXPENSE, { due: "2027-01-15T10:00" }),
        budgetItem(newId(), BudgetKind.EXPENSE, { repeat: "FREQ=DAILY" }),
        itemCreate(newId(), budget),
        itemCreate(newId(), rent),
        lineCreate(newId(), budget, "Notes", { budgetKind: BudgetKind.EXPENSE }),
        lineCreate(newId(), budget, "Home", { kind: LineKind.HEADING }),
        change("itemSetWhen", { itemId: rent }),
        change("itemSetWhen", { itemId: food, when: { starts: "2027-01-15" } }),
        change("itemSetTask", { itemId: food, task: true }),
        change("itemSetRepeat", { itemId: rent, ...monthly, repeat: "FREQ=DAILY" }),
        change("itemSetRepeat", { itemId: rent }),
      ),
    ).toEqual([
      "A budget item is Income, an Expense, a Debt, a Subscription or a Budget.",
      "Only an Expense, a Debt or a Subscription is paid by hand.",
      "A budget item needs the date it's next due.",
      "A budget item is due on one day, at no time.",
      "Nothing in the budget comes more often than once a week.",
      inBudget,
      inBudget,
      inBudget,
      "Only a line at the top of the Budget is in the section of a kind.",
      "Something that repeats needs a date.",
      "A Budget has no date.",
      "Only an Expense, a Debt or a Subscription is paid by hand.",
      "Nothing in the budget comes more often than once a week.",
      "A budget item comes on its rule's own dates.",
    ]);
  });

  it("changes its amount, due date and rule, keeping the amount given last", async () => {
    const rent = newId();
    await alex.make(budgetItem(rent, BudgetKind.EXPENSE));
    const amount = (value: bigint) => change("budgetSetAmount", { itemId: rent, amount: value });

    expect(
      await sam.make(
        amount(950_00n),
        amount(-1n),
        change("itemSetWhen", { itemId: rent, when: { starts: "2027-02-01" } }),
        change("itemSetRepeat", { itemId: rent, ...monthly, repeat: "FREQ=YEARLY" }),
      ),
    ).toEqual([null, "An amount must be more than nothing.", null, null]);
    await alex.makeAt(Date.now() - minute, amount(1n));

    await alex.sync();
    expect(alex.items.get(rent)).toMatchObject({
      when: { starts: "2027-02-01" },
      repeat: "FREQ=YEARLY",
      budget: { amount: 950_00n },
    });
  });

  it("becomes another kind, losing what it can't keep, and taking a date when it needs one", async () => {
    const gym = newId();
    await alex.make(
      budgetItem(gym, BudgetKind.SUBSCRIPTION, { task: true, repeat: "FREQ=YEARLY" }),
    );
    const become = (kind: BudgetKind, due = "") =>
      change("budgetSetKind", { itemId: gym, kind, due });

    expect(
      await sam.make(
        become(BudgetKind.EXPENSE, "2027-03-01"),
        become(BudgetKind.UNSPECIFIED),
        become(BudgetKind.BUDGET),
      ),
    ).toEqual([
      "It has a due date already.",
      "A budget item is Income, an Expense, a Debt, a Subscription or a Budget.",
      null,
    ]);
    await alex.sync();
    expect(alex.items.get(gym)).toMatchObject({
      task: false,
      repeat: "FREQ=MONTHLY",
      budget: { kind: BudgetKind.BUDGET },
    });
    expect(alex.items.get(gym)?.when).toBe(undefined);

    expect(
      await alex.make(
        become(BudgetKind.EXPENSE),
        become(BudgetKind.EXPENSE, "March"),
        become(BudgetKind.EXPENSE, "2027-03-01"),
      ),
    ).toEqual([
      "A budget item needs the date it's next due.",
      "A due date is a day, as in “2026-12-22”.",
      null,
    ]);
    await sam.sync();
    expect(sam.items.get(gym)).toMatchObject({
      when: { starts: "2027-03-01" },
      budget: { kind: BudgetKind.EXPENSE },
    });
  });

  it("moves to its next due date when it's paid", async () => {
    const rent = newId();
    await alex.make(budgetItem(rent, BudgetKind.EXPENSE, { task: true, due: "2026-12-22" }));
    const occurrence = "2026-12-22";
    const tick = { tickId: newId(), itemId: rent, occurrence, today: occurrence };

    await sam.make(change("itemTick", tick));

    await alex.sync();
    expect(alex.items.get(rent)?.when?.starts).toBe("2027-01-22");
    expect([...alex.ticks.values()]).toMatchObject([{ occurrence, doneBy: sam.memberId }]);
  });

  it("stays in the Budget, in any order, with lines in its document", async () => {
    const [rent, food, heading, line] = [newId(), newId(), newId(), newId()];
    await alex.make(
      budgetItem(rent, BudgetKind.EXPENSE),
      budgetItem(food, BudgetKind.BUDGET, { due: "" }),
      lineCreate(heading, budget, "Home", {
        kind: LineKind.HEADING,
        budgetKind: BudgetKind.EXPENSE,
      }),
      lineCreate(line, rent, "Paid from the joint account"),
    );
    const inbox = alex.space(SpaceKind.INBOX);

    expect(
      await alex.make(
        change("move", { id: rent, parentId: inbox }),
        change("move", { id: line, parentId: inbox }),
        change("move", { id: line, parentId: food }),
        change("move", { id: rent, parentId: budget }),
        change("lineSetKind", { lineId: heading, kind: LineKind.TEXT }),
        change("lineSetKind", { lineId: heading, kind: LineKind.SMALL_HEADING }),
        change("lineTurnIntoItem", { lineId: line, title: "Paid" }),
        change("itemTurnIntoText", { itemId: food }),
      ),
    ).toEqual([inBudget, inBudget, inBudget, null, inBudget, null, inBudget, null]);

    await sam.sync();
    expect(sam.rowsOf(budget)).toEqual([food, heading, rent]);
    expect(sam.rowsOf(rent)).toEqual([line]);
    expect(sam.items.has(food)).toBe(true);
  });

  it("goes with its statements when it's deleted, and comes back with them", async () => {
    const [loan, statementId] = [newId(), newId()];
    await alex.make(
      budgetItem(loan, BudgetKind.DEBT),
      change("debtSetStatement", {
        statementId,
        itemId: loan,
        on: "2026-12-01",
        balance: 5_000_00n,
      }),
      change("delete", { id: loan }),
    );
    await syncBoth();
    expect(sam.statements.size).toBe(0);

    await sam.make(change("restore", { id: loan }));

    await syncBoth();
    expect(alex.items.get(loan)?.budget?.kind).toBe(BudgetKind.DEBT);
    expect(alex.statements.has(statementId)).toBe(true);
  });
});

describe("a Debt's statements", () => {
  const statement = (
    itemId: string,
    values: { statementId?: string; on?: string; balance?: bigint; rate?: number } = {},
  ) =>
    change("debtSetStatement", {
      statementId: newId(),
      itemId,
      on: "2026-12-01",
      balance: 5_000_00n,
      ...values,
    });

  it("show to everyone who set each, until someone deletes it", async () => {
    const [loan, first, second] = [newId(), newId(), newId()];
    await alex.make(
      budgetItem(loan, BudgetKind.DEBT),
      statement(loan, { statementId: first, rate: 525 }),
      statement(loan, { statementId: second, on: "2027-01-01", balance: 0n }),
    );

    await sam.sync();
    expect(sam.statements.get(first)).toMatchObject({
      itemId: loan,
      on: "2026-12-01",
      balance: 5_000_00n,
      rate: 525,
      setBy: alex.memberId,
    });
    expect(sam.statements.get(second)).toMatchObject({ balance: 0n });
    expect(sam.statements.get(second)?.rate).toBe(undefined);

    const remove = change("debtDeleteStatement", { statementId: first });
    expect(await sam.make(remove, remove)).toEqual([null, null]);
    await alex.sync();
    expect([...alex.statements.keys()]).toEqual([second]);
  });

  it("are only for Debts, with a day, a balance and an id of their own", async () => {
    const [loan, rent, used, line] = [newId(), newId(), newId(), newId()];
    await alex.make(
      budgetItem(loan, BudgetKind.DEBT),
      budgetItem(rent, BudgetKind.EXPENSE),
      lineCreate(line, alex.space(SpaceKind.INBOX), "Loan"),
      statement(loan, { statementId: used }),
    );

    expect(
      await alex.make(
        statement(rent),
        statement(line),
        statement(loan, { statementId: used }),
        statement(loan, { statementId: "first" }),
        statement(loan, { on: "December" }),
        change("debtDeleteStatement", { statementId: newId() }),
        change("budgetSetAmount", { itemId: budget, amount: 1n }),
      ),
    ).toEqual([
      "Only a Debt has statements.",
      notBudgetItem,
      "A statement with this id already exists.",
      "A statement's id must be a UUID version 7.",
      "A statement is of a day, as in “2026-12-01”.",
      "There's no such statement.",
      notBudgetItem,
    ]);
    const [tooMuch, badRate] = await alex.make(
      statement(loan, { balance: -1n }),
      statement(loan, { rate: -1 }),
    );
    expect(tooMuch).not.toBe(null);
    expect(badRate).not.toBe(null);
  });
});
