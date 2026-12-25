import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  changesBackTo,
  draftNameProblem,
  dueFrom,
  latestStatements,
  undoneDraftName,
} from "@foyer/shared";
import { BudgetKind, DebtStatementSchema } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  BudgetDraftChangeKind,
  type BudgetPlan,
  BudgetPlanSchema,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { type Item, ItemSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { type Line, LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";

const { ADD, EDIT, REMOVE } = BudgetDraftChangeKind;

const today = "2026-12-22";

const item = (
  id: string,
  values: Omit<MessageInitShape<typeof ItemSchema>, "$typeName"> = {},
): Item =>
  create(ItemSchema, {
    id,
    parentId: "budget",
    title: id,
    position: "V",
    when: { starts: "2027-01-15" },
    repeat: "FREQ=MONTHLY",
    budget: { kind: BudgetKind.EXPENSE, amount: 100n },
    ...values,
  });

const line = (id: string, parentId: string, text = id): Line =>
  create(LineSchema, {
    id,
    parentId,
    text,
    kind: LineKind.HEADING,
    position: "V",
    budgetKind: parentId === "budget" ? BudgetKind.EXPENSE : BudgetKind.UNSPECIFIED,
  });

const statement = (id: string, on: string, values: { rate?: number; setAt?: number } = {}) => {
  const { setAt = 0, ...rest } = values;
  const set = { id, itemId: "loan", on, balance: 5n, setAt: timestampFromMs(setAt), ...rest };
  return create(DebtStatementSchema, set);
};

const plan = (values: Omit<MessageInitShape<typeof BudgetPlanSchema>, "$typeName">): BudgetPlan =>
  create(BudgetPlanSchema, values);

function newIds() {
  let made = 0;
  return () => {
    made += 1;
    return `new-${made}`;
  };
}

describe("a draft's name", () => {
  it("is up to 100 characters", () => {
    expect(draftNameProblem("New car")).toBe(null);
    expect(draftNameProblem("")).toBe("A draft's name can't be blank.");
    expect(draftNameProblem("a".repeat(101))).toBe(
      "A draft's name can't be longer than 100 characters.",
    );
  });
});

describe("a due date moved on", () => {
  it("is the first by its rule on or after a day", () => {
    expect(dueFrom("2026-12-01", "FREQ=WEEKLY", today)).toBe("2026-12-22");
    expect(dueFrom("2026-12-02", "FREQ=WEEKLY", today)).toBe("2026-12-23");
    expect(dueFrom("2027-01-15", "FREQ=WEEKLY", today)).toBe("2027-01-15");
    expect(dueFrom("", "FREQ=MONTHLY", today)).toBe("");
    expect(dueFrom("2026-12-01", "FREQ=HOURLY", today)).toBe("2026-12-01");
  });
});

describe("the statements a plan keeps", () => {
  const idsOf = (statements: Parameters<typeof latestStatements>[0]) =>
    latestStatements(statements).map(({ id }) => id);

  it("are each Debt's latest, with the one its rate comes from", () => {
    const rated = statement("a", "2026-10-01", { rate: 500 });
    const older = statement("b", "2026-11-01");
    const latest = statement("c", "2026-12-01");

    expect(idsOf([latest, rated, older])).toEqual(["a", "c"]);
    expect(idsOf([statement("d", "2027-01-01", { rate: 600 }), latest, rated])).toEqual(["d"]);
    expect(idsOf([])).toEqual([]);
  });

  it("take the one set last of two on the same day", () => {
    const first = statement("b", "2026-12-01", { setAt: 1 });
    const second = statement("a", "2026-12-01", { setAt: 2 });

    expect(idsOf([second, first])).toEqual(["a"]);
    expect(idsOf([statement("a", "2026-12-01"), statement("b", "2026-12-01")])).toEqual(["b"]);
  });
});

describe("the changes back to an earlier plan", () => {
  it("are none for the same plan, even once due dates moved on", () => {
    const earlier = plan({ items: [item("rent", { when: { starts: "2026-11-15" } })] });
    const now = plan({ items: [item("rent", { when: { starts: "2027-01-15" } })] });

    expect(changesBackTo(now, earlier, today, newIds())).toEqual([]);
  });

  it("edit what differs, add what's gone and remove what's new", () => {
    const loan = item("loan", {
      budget: { kind: BudgetKind.DEBT, amount: 7n },
      when: { starts: "2026-12-10" },
    });
    const earlier = plan({
      items: [item("rent"), loan],
      lines: [line("home", "budget"), line("note", "loan"), line("top", "budget")],
      statements: [statement("a", "2026-10-01", { rate: 500 }), statement("b", "2026-12-01")],
    });
    const now = plan({
      items: [
        item("rent", { title: "Flat", budget: { kind: BudgetKind.EXPENSE, amount: 2n } }),
        item("car"),
      ],
      lines: [line("home", "budget", "Flat"), line("other", "budget"), line("in-car", "car")],
    });

    const changes = changesBackTo(now, earlier, today, newIds());

    expect(changes).toHaveLength(7);
    expect(changes).toMatchObject([
      { targetId: "rent", change: EDIT, target: { value: { title: "rent", amount: 100n } } },
      {
        targetId: "new-1",
        change: ADD,
        target: {
          case: "item",
          value: {
            title: "loan",
            due: "2027-01-10",
            statement: { on: "2026-12-01", balance: 5n, rate: 500 },
          },
        },
      },
      { targetId: "car", change: REMOVE },
      { targetId: "home", change: EDIT, target: { case: "line", value: { text: "home" } } },
      { change: ADD, target: { case: "line", value: { text: "note", parentId: "new-1" } } },
      {
        change: ADD,
        target: { value: { text: "top", parentId: "", budgetKind: BudgetKind.EXPENSE } },
      },
      { targetId: "other", change: REMOVE },
    ]);
  });
});

describe("the name of a draft that puts the plan back", () => {
  it("says which draft it undoes, and is never too long for a draft", () => {
    expect(undoneDraftName("Cheaper")).toBe("Cheaper, undone");
    const longest = undoneDraftName("🏡".repeat(100));
    expect(longest).toMatch(/🏡, undone$/u);
    expect(draftNameProblem(longest)).toBeNull();
  });
});
