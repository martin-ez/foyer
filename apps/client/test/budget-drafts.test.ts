import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  type BudgetDraft,
  type BudgetDraftChange,
  BudgetDraftChangeKind,
  BudgetDraftChangeSchema,
  BudgetDraftSchema,
  BudgetDraftTarget,
  BudgetVersionSchema,
} from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import { DebtStatementSchema } from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import {
  BudgetKind,
  type Item,
  ItemKind,
  ItemSchema,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ListLine, ListLineSchema } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { describe, expect, it, vi } from "vitest";
import { draftEditor, draftListChanges } from "../src/budget/budget-editing";
import {
  type BudgetPlanNow,
  beforeDraft,
  describeChanges,
  earlierPlans,
  layDraft,
  openDrafts,
} from "../src/budget/drafts";

const space = create(SpaceSchema, { id: "budget", name: "Budget", kind: SpaceKind.BUDGET });

function bill(id: string, more: MessageInitShape<typeof ItemSchema> = {}): Item {
  return create(ItemSchema, {
    id,
    kind: ItemKind.BUDGET,
    spaceId: space.id,
    title: id,
    position: "a",
    budgetKind: BudgetKind.EXPENSE,
    amount: 1000n,
    repeat: "FREQ=MONTHLY",
    date: "2026-12-01",
    paidByHand: true,
    ...more,
  });
}

function heading(id: string, markdown: string): ListLine {
  return create(ListLineSchema, { id, spaceId: space.id, position: "a", markdown });
}

function planOf(items: Item[], lines: ListLine[] = []): BudgetPlanNow {
  return {
    space,
    items: new Map(items.map((item) => [item.id, item])),
    listLines: new Map(lines.map((line) => [line.id, line])),
    debtStatements: new Map(),
  };
}

function draft(id = "trying", more: MessageInitShape<typeof BudgetDraftSchema> = {}): BudgetDraft {
  return create(BudgetDraftSchema, { id, name: id, madeBy: "me", ...more });
}

let changeCount = 0;

function change(
  targetId: string,
  more: MessageInitShape<typeof BudgetDraftChangeSchema>,
): BudgetDraftChange {
  changeCount += 1;
  return create(BudgetDraftChangeSchema, {
    id: `change ${changeCount}`,
    draftId: "trying",
    targetId,
    target: BudgetDraftTarget.ITEM,
    change: BudgetDraftChangeKind.EDIT,
    ...more,
  });
}

const itemFields = (value: MessageInitShape<typeof BudgetDraftChangeSchema>["fields"]) => ({
  fields: value,
});

describe("layDraft", () => {
  it("lays the draft's edits over the plan, leaving the plan as it is", () => {
    const plan = planOf([bill("Rent"), bill("Phone")]);

    const drafted = layDraft(plan, draft(), [
      change(
        "Rent",
        itemFields({ case: "item", value: { amount: 1200n, title: "Rent, new flat" } }),
      ),
    ]);

    expect(drafted.items.get("Rent")).toMatchObject({ amount: 1200n, title: "Rent, new flat" });
    expect(drafted.items.get("Phone")).toBe(plan.items.get("Phone"));
    expect(plan.items.get("Rent")?.amount).toBe(1000n);
    expect(drafted.marks).toEqual(new Map([["Rent", "changed"]]));
    expect(drafted.changes).toBe(1);
  });

  it("adds the items and lines the draft adds, in the Budget space", () => {
    const plan = planOf([]);

    const drafted = layDraft(plan, draft(), [
      change("Gym", {
        change: BudgetDraftChangeKind.ADD,
        fields: {
          case: "item",
          value: { title: "Gym", amount: 4000n, budgetKind: BudgetKind.SUBSCRIPTION },
        },
      }),
      change("Health", {
        target: BudgetDraftTarget.LINE,
        change: BudgetDraftChangeKind.ADD,
        fields: {
          case: "line",
          value: { markdown: "## Health", position: "b", budgetKind: BudgetKind.SUBSCRIPTION },
        },
      }),
    ]);

    expect(drafted.items.get("Gym")).toMatchObject({
      spaceId: space.id,
      kind: ItemKind.BUDGET,
      title: "Gym",
      amount: 4000n,
      budgetKind: BudgetKind.SUBSCRIPTION,
    });
    expect(drafted.listLines.get("Health")).toMatchObject({
      spaceId: space.id,
      markdown: "## Health",
      budgetKind: BudgetKind.SUBSCRIPTION,
    });
    expect(drafted.marks).toEqual(
      new Map([
        ["Gym", "added"],
        ["Health", "added"],
      ]),
    );
  });

  it("keeps the items the draft takes out, marked, and leaves out the lines it takes out", () => {
    const plan = planOf([bill("Rent")], [heading("Housing", "## Housing")]);

    const drafted = layDraft(plan, draft(), [
      change("Rent", { change: BudgetDraftChangeKind.REMOVE }),
      change("Housing", { target: BudgetDraftTarget.LINE, change: BudgetDraftChangeKind.REMOVE }),
    ]);

    expect(drafted.items.get("Rent")).toBe(plan.items.get("Rent"));
    expect(drafted.listLines.has("Housing")).toBe(false);
    expect(drafted.marks).toEqual(
      new Map([
        ["Rent", "removed"],
        ["Housing", "removed"],
      ]),
    );
  });

  it("makes an item turned into a Budget come monthly, with no due date, paid automatically", () => {
    const plan = planOf([bill("Food", { repeat: "FREQ=WEEKLY" })]);

    const drafted = layDraft(plan, draft(), [
      change("Food", itemFields({ case: "item", value: { budgetKind: BudgetKind.BUDGET } })),
    ]);

    expect(drafted.items.get("Food")).toMatchObject({
      budgetKind: BudgetKind.BUDGET,
      repeat: "FREQ=MONTHLY",
      date: "",
      paidByHand: false,
    });
  });

  it("sets a Debt's balance from the draft's statement, after any the plan has that day", () => {
    const card = bill("Card", { budgetKind: BudgetKind.DEBT });
    const plan: BudgetPlanNow = {
      ...planOf([card]),
      debtStatements: new Map([
        [
          "kept",
          create(DebtStatementSchema, {
            id: "kept",
            itemId: "Card",
            on: "2026-12-01",
            balance: 500_000n,
            rate: 1990,
            setAt: timestampFromMs(Date.parse("2026-12-01T10:00:00Z")),
          }),
        ],
      ]),
    };

    const drafted = layDraft(plan, draft(), [
      change(
        "Card",
        itemFields({
          case: "item",
          value: { statement: { on: "2026-12-01", balance: 400_000n, rate: 1500 } },
        }),
      ),
    ]);

    const statements = [...drafted.debtStatements.values()];
    expect(statements).toHaveLength(2);
    const [kept, drafts] = statements;
    expect(drafts).toMatchObject({
      itemId: "Card",
      on: "2026-12-01",
      balance: 400_000n,
      rate: 1500,
    });
    expect(Number(drafts?.setAt?.seconds)).toBeGreaterThan(Number(kept?.setAt?.seconds));
    expect(plan.debtStatements.size).toBe(1);
  });

  it("counts the changes to what the plan no longer has as dropped, and applies none of them", () => {
    const plan = planOf([bill("Rent")]);

    const drafted = layDraft(plan, draft(), [
      change("Rent", itemFields({ case: "item", value: { amount: 900n } })),
      change("Phone", itemFields({ case: "item", value: { amount: 900n } })),
      change("Housing", { target: BudgetDraftTarget.LINE, change: BudgetDraftChangeKind.REMOVE }),
    ]);

    expect(drafted.changes).toBe(1);
    expect(drafted.dropped).toBe(2);
    expect([...drafted.items.keys()]).toEqual(["Rent"]);
  });

  it("leaves out other drafts' changes", () => {
    const plan = planOf([bill("Rent")]);

    const drafted = layDraft(plan, draft(), [
      change("Rent", { draftId: "another", change: BudgetDraftChangeKind.REMOVE }),
    ]);

    expect(drafted.marks.size).toBe(0);
    expect(drafted.changes).toBe(0);
  });
});

describe("openDrafts", () => {
  it("lists the drafts still open, the oldest first", () => {
    const at = (iso: string) => timestampFromMs(Date.parse(iso));
    const drafts = [
      draft("Later", { madeAt: at("2026-12-10T00:00:00Z") }),
      draft("Made the plan", {
        madeAt: at("2026-12-01T00:00:00Z"),
        closedAt: at("2026-12-02T00:00:00Z"),
      }),
      draft("Sooner", { madeAt: at("2026-12-05T00:00:00Z") }),
    ];

    expect(openDrafts(drafts).map(({ name }) => name)).toEqual(["Sooner", "Later"]);
  });
});

describe("earlierPlans", () => {
  it("lists the earlier plans, the latest first", () => {
    const version = (id: string, iso: string) =>
      create(BudgetVersionSchema, { id, madeAt: timestampFromMs(Date.parse(iso)) });

    const plans = earlierPlans([
      version("first", "2026-10-01T00:00:00Z"),
      version("latest", "2026-12-01T00:00:00Z"),
      version("second", "2026-11-01T00:00:00Z"),
    ]);

    expect(plans.map(({ id }) => id)).toEqual(["latest", "second", "first"]);
  });
});

describe("how drafts are named and counted", () => {
  it("names a draft putting an earlier plan back after the draft made the plan then", () => {
    expect(beforeDraft("Move to Lyon")).toBe("Before “Move to Lyon”");
  });

  it("counts one change, and more", () => {
    expect(describeChanges(1)).toBe("1 change");
    expect(describeChanges(0)).toBe("0 changes");
    expect(describeChanges(4)).toBe("4 changes");
  });
});

describe("draftListChanges", () => {
  const plan = planOf([bill("Rent"), bill("Phone")], [heading("Housing", "## Housing")]);
  const drafted = layDraft(plan, draft(), [
    change("Phone", { change: BudgetDraftChangeKind.REMOVE }),
  ]);

  it("turns typing in the list into what it does to the draft's lines and items", () => {
    const changes = draftListChanges(
      [
        {
          kind: "addLine",
          lineId: "Kids",
          parentId: "",
          position: "b",
          markdown: "## Kids",
          budgetKind: BudgetKind.EXPENSE,
        },
        { kind: "editLine", lineId: "Housing", markdown: "## Home" },
        { kind: "moveLine", lineId: "Housing", parentId: "", position: "c" },
        { kind: "deleteLine", lineId: "Kids" },
        { kind: "retitle", itemId: "Rent", title: "Rent, new flat" },
        { kind: "placeItem", itemId: "Rent", parentId: "", position: "d" },
        { kind: "deleteItem", itemId: "Rent" },
      ],
      drafted,
    );

    const { ADD, EDIT, REMOVE } = BudgetDraftChangeKind;
    const { ITEM, LINE } = BudgetDraftTarget;
    expect(changes).toEqual([
      {
        targetId: "Kids",
        target: LINE,
        change: ADD,
        fields: {
          case: "line",
          value: {
            markdown: "## Kids",
            position: "b",
            parentId: "",
            budgetKind: BudgetKind.EXPENSE,
          },
        },
      },
      {
        targetId: "Housing",
        target: LINE,
        change: EDIT,
        fields: { case: "line", value: { markdown: "## Home" } },
      },
      {
        targetId: "Housing",
        target: LINE,
        change: EDIT,
        fields: { case: "line", value: { position: "c" } },
      },
      { targetId: "Kids", target: LINE, change: REMOVE },
      {
        targetId: "Rent",
        target: ITEM,
        change: EDIT,
        fields: { case: "item", value: { title: "Rent, new flat" } },
      },
      {
        targetId: "Rent",
        target: ITEM,
        change: EDIT,
        fields: { case: "item", value: { position: "d" } },
      },
      { targetId: "Rent", target: ITEM, change: REMOVE },
    ]);
  });

  it("leaves alone the items the draft already takes out", () => {
    const changes = draftListChanges(
      [
        { kind: "retitle", itemId: "Phone", title: "Mobile" },
        { kind: "placeItem", itemId: "Phone", parentId: "", position: "z" },
        { kind: "deleteItem", itemId: "Phone" },
      ],
      drafted,
    );

    expect(changes).toEqual([]);
  });
});

describe("draftEditor", () => {
  const plan = planOf([bill("Rent"), bill("Phone")]);
  const drafted = layDraft(plan, draft("Cheaper"), [
    change("Phone", { draftId: "Cheaper", change: BudgetDraftChangeKind.REMOVE }),
  ]);

  it("changes an item in the draft, as one action named after it", () => {
    const sync = { changeDraft: vi.fn() };

    draftEditor(sync, drafted).setAmount("Rent", 900n);

    expect(sync.changeDraft).toHaveBeenCalledWith(
      "Cheaper",
      [
        {
          targetId: "Rent",
          target: BudgetDraftTarget.ITEM,
          change: BudgetDraftChangeKind.EDIT,
          fields: { case: "item", value: { amount: 900n } },
        },
      ],
      "changing “Rent” in “Cheaper”",
    );
  });

  it("sets a Debt's balance and when an item is due in the draft", () => {
    const sync = { changeDraft: vi.fn() };
    const editor = draftEditor(sync, drafted);

    editor.setStatement("Rent", { on: "2026-12-01", balance: 100n });
    editor.setDate("Rent", "2026-12-15", { frequency: "monthly", interval: 1, on: { day: 15 } });

    const fields = sync.changeDraft.mock.calls.map(([, [made]]) => made.fields.value);
    expect(fields).toEqual([
      { statement: { on: "2026-12-01", balance: 100n, rate: undefined } },
      { date: "2026-12-15", repeat: "FREQ=MONTHLY;BYMONTHDAY=15" },
    ]);
  });

  it("changes nothing in an item the draft takes out", () => {
    const sync = { changeDraft: vi.fn() };

    draftEditor(sync, drafted).setAmount("Phone", 10n);

    expect(sync.changeDraft).not.toHaveBeenCalled();
  });
});
