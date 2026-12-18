import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  budgetDraftNameProblem,
  changesBackTo,
  dueDateFrom,
  latestStatements,
} from "@foyer/shared";
import {
  BudgetDraftChangeKind,
  BudgetDraftTarget,
  BudgetPlanSchema,
} from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import { type DebtStatement, DebtStatementSchema } from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import { BudgetKind, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { ListLineSchema } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { describe, expect, it } from "vitest";

const today = "2026-12-18";

function item(init: MessageInitShape<typeof ItemSchema>) {
  return create(ItemSchema, {
    kind: ItemKind.BUDGET,
    budgetKind: BudgetKind.EXPENSE,
    amount: 100_00n,
    repeat: "FREQ=MONTHLY",
    date: "2027-01-01",
    position: "a",
    ...init,
  });
}

function line(init: MessageInitShape<typeof ListLineSchema>) {
  return create(ListLineSchema, { position: "b", ...init });
}

function statement(
  id: string,
  on: string,
  balance: bigint,
  rate?: number,
  setAt = 0,
): DebtStatement {
  return create(DebtStatementSchema, {
    id,
    itemId: "car",
    on,
    balance,
    ...(rate === undefined ? {} : { rate }),
    setAt: timestampFromMs(setAt),
  });
}

function plan(init: MessageInitShape<typeof BudgetPlanSchema>) {
  return create(BudgetPlanSchema, init);
}

function counter() {
  let next = 0;
  return () => `new ${++next}`;
}

function summary(changes: ReturnType<typeof changesBackTo>) {
  return changes.map(({ targetId, target, change, fields }) => ({
    targetId,
    target: BudgetDraftTarget[target],
    change: BudgetDraftChangeKind[change],
    fields: fields.value ?? null,
  }));
}

describe("budgetDraftNameProblem", () => {
  it("takes a name of 1 to 100 characters", () => {
    expect(budgetDraftNameProblem("Trim subscriptions")).toBeNull();
    expect(budgetDraftNameProblem("x".repeat(100))).toBeNull();
    expect(budgetDraftNameProblem("")).toBe("A draft's name can't be blank.");
    expect(budgetDraftNameProblem("x".repeat(101))).toBe(
      "A draft's name can't be longer than 100 characters.",
    );
  });
});

describe("dueDateFrom", () => {
  it("moves a past due date on by its rule to the first on or after the day", () => {
    expect(dueDateFrom("2026-11-01", "FREQ=MONTHLY", today)).toBe("2027-01-01");
    expect(dueDateFrom("2026-12-03", "FREQ=WEEKLY;INTERVAL=2", today)).toBe("2026-12-31");
    expect(dueDateFrom("2026-12-18", "FREQ=MONTHLY", today)).toBe("2026-12-18");
  });

  it("leaves a date on or after the day, and no date, as they are", () => {
    expect(dueDateFrom("2027-03-01", "FREQ=YEARLY", today)).toBe("2027-03-01");
    expect(dueDateFrom("", "FREQ=MONTHLY", today)).toBe("");
  });
});

describe("latestStatements", () => {
  it("keeps each Debt's latest statement, and the one before that gives its rate", () => {
    const rated = statement("1", "2026-10-01", 900_000n, 1990);
    const unrated = statement("2", "2026-11-01", 880_000n);
    const latest = statement("3", "2026-12-01", 860_000n);
    const other = create(DebtStatementSchema, { id: "4", itemId: "card", on: "2026-12-01" });

    expect(latestStatements([latest, rated, unrated, other])).toEqual([rated, latest, other]);
    expect(latestStatements([rated, statement("5", "2026-12-01", 0n, 0)])).toEqual([
      statement("5", "2026-12-01", 0n, 0),
    ]);
  });

  it("counts the one set later as the later of two on the same day", () => {
    const first = statement("b", "2026-12-01", 1n, 100, 1_000);
    const second = statement("a", "2026-12-01", 2n, 100, 2_000);

    expect(latestStatements([second, first])).toEqual([second]);
  });
});

describe("changesBackTo", () => {
  it("changes nothing when the plan is as it was", () => {
    const rent = item({ id: "rent" });
    const heading = line({ id: "heading", budgetKind: BudgetKind.EXPENSE, markdown: "## Home" });
    const same = plan({ items: [rent], lines: [heading] });

    expect(changesBackTo(same, same, today, counter())).toEqual([]);
  });

  it("changes back each field that differs, and only those", () => {
    const now = item({ id: "rent", title: "Rent", amount: 1_500_00n, paidByHand: true });
    const then = item({ id: "rent", title: "Flat", amount: 1_200_00n, paidByHand: true });

    expect(
      summary(changesBackTo(plan({ items: [now] }), plan({ items: [then] }), today, counter())),
    ).toEqual([
      {
        targetId: "rent",
        target: "ITEM",
        change: "EDIT",
        fields: expect.objectContaining({ title: "Flat", amount: 1_200_00n }),
      },
    ]);
    const [edit] = changesBackTo(plan({ items: [now] }), plan({ items: [then] }), today, counter());
    expect(edit?.fields.case === "item" && edit.fields.value.paidByHand).toBeUndefined();
  });

  it("leaves a due date that only moved on as bills were paid", () => {
    const now = item({ id: "rent", date: "2027-01-01" });
    const unpaid = item({ id: "rent", date: "2026-12-01" });
    const then = item({ id: "rent", date: "2026-10-01" });

    expect(
      changesBackTo(plan({ items: [now] }), plan({ items: [then] }), today, counter()),
    ).toEqual([]);
    expect(
      changesBackTo(plan({ items: [unpaid] }), plan({ items: [then] }), today, counter()),
    ).toEqual([]);
  });

  it("makes a bill paid automatically since paid by hand again from its next due date on or after today", () => {
    const automatic = item({ id: "rent", date: "2026-10-01" });
    const then = item({ id: "rent", date: "2026-09-01", paidByHand: true });

    const [edit] = changesBackTo(
      plan({ items: [automatic] }),
      plan({ items: [then] }),
      today,
      counter(),
    );

    expect(edit?.fields.value).toEqual(
      expect.objectContaining({ paidByHand: true, date: "2027-01-01" }),
    );
  });

  it("changes a due date back when the earlier one, moved on, falls on another day", () => {
    const now = item({ id: "rent", date: "2027-01-05" });
    const then = item({ id: "rent", date: "2026-10-01" });

    const [edit] = changesBackTo(plan({ items: [now] }), plan({ items: [then] }), today, counter());

    expect(edit?.fields.value).toEqual(expect.objectContaining({ date: "2027-01-01" }));
  });

  it("adds back what the plan no longer has with new ids, a Debt with its statement", () => {
    const car = item({
      id: "car",
      title: "Car loan",
      budgetKind: BudgetKind.DEBT,
      date: "2026-11-15",
    });
    const note = line({ id: "note", parentId: "car", markdown: "Fixed rate" });
    const statements = [
      statement("1", "2026-09-15", 1_000_000n, 690),
      statement("2", "2026-10-15", 980_000n),
    ];

    const changes = changesBackTo(
      plan({}),
      plan({ items: [car], lines: [note], statements }),
      today,
      counter(),
    );

    expect(summary(changes)).toEqual([
      {
        targetId: "new 1",
        target: "ITEM",
        change: "ADD",
        fields: expect.objectContaining({
          title: "Car loan",
          budgetKind: BudgetKind.DEBT,
          amount: 100_00n,
          repeat: "FREQ=MONTHLY",
          date: "2027-01-15",
          paidByHand: false,
          position: "a",
          statement: expect.objectContaining({ on: "2026-10-15", balance: 980_000n, rate: 690 }),
        }),
      },
      {
        targetId: "new 2",
        target: "LINE",
        change: "ADD",
        fields: expect.objectContaining({
          parentId: "new 1",
          markdown: "Fixed rate",
          position: "b",
        }),
      },
    ]);
  });

  it("removes what the plan has that it didn't, leaving the lines that go with their item", () => {
    const gym = item({ id: "gym", budgetKind: BudgetKind.SUBSCRIPTION });
    const note = line({ id: "note", parentId: "gym", markdown: "Cancel in March" });
    const heading = line({ id: "heading", budgetKind: BudgetKind.EXPENSE, markdown: "## Car" });

    const changes = changesBackTo(
      plan({ items: [gym], lines: [note, heading] }),
      plan({}),
      today,
      counter(),
    );

    expect(summary(changes)).toEqual([
      { targetId: "gym", target: "ITEM", change: "REMOVE", fields: null },
      { targetId: "heading", target: "LINE", change: "REMOVE", fields: null },
    ]);
  });

  it("changes back a line's words and place", () => {
    const now = line({ id: "heading", budgetKind: BudgetKind.EXPENSE, markdown: "## Car" });
    const then = line({ ...now, markdown: "## Cars", position: "c" });

    expect(
      summary(changesBackTo(plan({ lines: [now] }), plan({ lines: [then] }), today, counter())),
    ).toEqual([
      {
        targetId: "heading",
        target: "LINE",
        change: "EDIT",
        fields: expect.objectContaining({ markdown: "## Cars", position: "c" }),
      },
    ]);
  });

  it("changes a Budget back into a bill with its due date moved on", () => {
    const now = item({ id: "fuel", budgetKind: BudgetKind.BUDGET, date: "" });
    const then = item({ id: "fuel", budgetKind: BudgetKind.EXPENSE, date: "2026-11-20" });

    const [edit] = changesBackTo(plan({ items: [now] }), plan({ items: [then] }), today, counter());

    expect(edit?.fields.value).toEqual(
      expect.objectContaining({ budgetKind: BudgetKind.EXPENSE, date: "2026-12-20" }),
    );
  });
});
