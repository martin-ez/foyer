import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { budgetRule, byPosition, type RepeatRule } from "@foyer/shared";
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
import { budgetDocument } from "../src/budget/budget-document";
import { draftEditor, draftListChanges, planEditor } from "../src/budget/budget-editing";
import {
  type BudgetPlanNow,
  beforeDraft,
  describeChanges,
  earlierPlans,
  layDraft,
  openDrafts,
  takenOutOf,
} from "../src/budget/drafts";
import { budgetNow, draftedOf, openDraft } from "../src/budget/open-draft";
import type { AddedBudgetItem, BudgetState, HouseholdSync } from "../src/sync/household-sync";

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

  it("counts the lines it adds under an item it adds with that item", () => {
    const plan = planOf([bill("Rent")]);
    const under = (id: string, parentId: string) =>
      change(id, {
        target: BudgetDraftTarget.LINE,
        change: BudgetDraftChangeKind.ADD,
        fields: { case: "line", value: { markdown: id, position: "a", parentId } },
      });

    const drafted = layDraft(plan, draft(), [
      change("Gym", {
        change: BudgetDraftChangeKind.ADD,
        fields: { case: "item", value: { title: "Gym", budgetKind: BudgetKind.SUBSCRIPTION } },
      }),
      under("Mondays", "Gym"),
      under("Thursdays", "Gym"),
      under("Paid yearly", "Rent"),
    ]);

    expect(drafted.changes).toBe(2);
    expect(drafted.listLines.get("Thursdays")?.parentId).toBe("Gym");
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

  it("changes the words and places of the plan's lines the draft edits", () => {
    const plan = planOf([], [heading("Housing", "## Housing")]);

    const drafted = layDraft(plan, draft(), [
      change("Housing", {
        target: BudgetDraftTarget.LINE,
        fields: { case: "line", value: { markdown: "## Home", position: "z" } },
      }),
    ]);

    expect(drafted.listLines.get("Housing")).toMatchObject({ markdown: "## Home", position: "z" });
    expect(drafted.marks.get("Housing")).toBe("changed");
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

describe("takenOutOf", () => {
  it("gives the items the draft takes out, but not the lines", () => {
    const plan = planOf([bill("Rent"), bill("Phone")], [heading("Housing", "## Housing")]);

    const drafted = layDraft(plan, draft(), [
      change("Phone", { change: BudgetDraftChangeKind.REMOVE }),
      change("Rent", itemFields({ case: "item", value: { amount: 1n } })),
      change("Housing", { target: BudgetDraftTarget.LINE, change: BudgetDraftChangeKind.REMOVE }),
    ]);

    expect(takenOutOf(drafted)).toEqual(new Set(["Phone"]));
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
    const sync = { changeDraft: vi.fn(), undoDraftStatement: vi.fn() };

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
    const sync = { changeDraft: vi.fn(), undoDraftStatement: vi.fn() };
    const editor = draftEditor(sync, drafted);

    editor.setStatement("Rent", { on: "2026-12-01", balance: 100n });
    editor.setDate("Rent", "2026-12-15", { frequency: "monthly", interval: 1, on: { day: 15 } });

    const fields = sync.changeDraft.mock.calls.map(([, [made]]) => made.fields.value);
    expect(fields).toEqual([
      { statement: { on: "2026-12-01", balance: 100n, rate: undefined } },
      { date: "2026-12-15", repeat: "FREQ=MONTHLY;BYMONTHDAY=15" },
    ]);
  });

  it("sets who pays an item, how often it comes and its kind in the draft, its date with them when given", () => {
    const sync = { changeDraft: vi.fn(), undoDraftStatement: vi.fn() };
    const editor = draftEditor(sync, drafted);
    const weekly = { frequency: "weekly" as const, interval: 1, days: [] };

    editor.setPaidByHand("Rent", false, "2026-12-18");
    editor.setRepeat("Rent", weekly);
    editor.setRepeat("Rent", weekly, "2026-12-08");
    editor.setKind("Rent", BudgetKind.SUBSCRIPTION, "");
    editor.setKind("Rent", BudgetKind.DEBT, "2026-12-20");

    const fields = sync.changeDraft.mock.calls.map(([, [made]]) => made.fields.value);
    expect(fields).toEqual([
      { paidByHand: false },
      { repeat: "FREQ=WEEKLY" },
      { repeat: "FREQ=WEEKLY", date: "2026-12-08" },
      { budgetKind: BudgetKind.SUBSCRIPTION },
      { budgetKind: BudgetKind.DEBT, date: "2026-12-20" },
    ]);
  });

  it("makes an automatic bill whose date has passed paid by hand from its next due date in the draft", () => {
    const sync = { changeDraft: vi.fn(), undoDraftStatement: vi.fn() };
    const automatic = bill("Water", { date: "2026-10-01", paidByHand: false });
    const editor = draftEditor(sync, layDraft(planOf([automatic]), draft("Cheaper"), []));

    editor.setPaidByHand("Water", true, "2026-12-18");
    editor.setPaidByHand("Water", true, "2026-10-01");

    const fields = sync.changeDraft.mock.calls.map(([, [made]]) => made.fields.value);
    expect(fields).toEqual([{ paidByHand: true, date: "2027-01-01" }, { paidByHand: true }]);
  });

  it("makes typing in the list one action in the draft", () => {
    const sync = { changeDraft: vi.fn(), undoDraftStatement: vi.fn() };

    draftEditor(sync, drafted).editList([{ kind: "retitle", itemId: "Rent", title: "Home" }]);

    expect(sync.changeDraft).toHaveBeenCalledWith(
      "Cheaper",
      [
        expect.objectContaining({
          targetId: "Rent",
          fields: { case: "item", value: { title: "Home" } },
        }),
      ],
      "changing the list in “Cheaper”",
    );
  });

  it("changes nothing in an item the draft takes out", () => {
    const sync = { changeDraft: vi.fn(), undoDraftStatement: vi.fn() };

    draftEditor(sync, drafted).setAmount("Phone", 10n);

    expect(sync.changeDraft).not.toHaveBeenCalled();
  });

  it("deletes only the statement the draft sets, taking back that alone", () => {
    const card = bill("Card", { budgetKind: BudgetKind.DEBT });
    const kept = create(DebtStatementSchema, { id: "kept", itemId: "Card", on: "2026-12-01" });
    const plan = { ...planOf([card]), debtStatements: new Map([["kept", kept]]) };
    const statement = { on: "2026-12-10", balance: 100n };
    const setting = layDraft(plan, draft("Cheaper"), [
      change("Card", {
        draftId: "Cheaper",
        ...itemFields({ case: "item", value: { amount: 5n, statement } }),
      }),
    ]);
    const sync = { changeDraft: vi.fn(), undoDraftStatement: vi.fn() };
    const editor = draftEditor(sync, setting);
    const [drafts] = [...setting.debtStatements.keys()].filter((id) => id !== "kept");
    if (!drafts) throw new Error("No statement in the draft");

    expect(editor.deletesStatement("kept")).toBe(false);
    expect(editor.deletesStatement(drafts)).toBe(true);
    editor.deleteStatement("Card", "kept");
    editor.deleteStatement("Card", drafts);

    expect(sync.undoDraftStatement.mock.calls).toEqual([["Cheaper", "Card"]]);
    expect(sync.changeDraft).not.toHaveBeenCalled();
  });
});

describe("adding a budget item", () => {
  const trying = draft("trying");
  const plan = planOf([bill("Rent", { position: "m" })]);
  const drafted = layDraft(plan, trying, []);
  const monthly: RepeatRule = { frequency: "monthly", interval: 1, on: null };
  const internet: AddedBudgetItem = {
    budgetKind: BudgetKind.EXPENSE,
    amount: 4500n,
    repeat: monthly,
    date: "2026-12-20",
    paidByHand: true,
  };
  const draftSync = () => ({
    changeDraft: vi.fn<HouseholdSync["changeDraft"]>(),
    undoDraftStatement: vi.fn(),
  });
  const draftWith = (calls: Parameters<HouseholdSync["changeDraft"]>[]) =>
    layDraft(
      plan,
      trying,
      calls.flatMap(([draftId, made]) =>
        made.map((each, index) =>
          create(BudgetDraftChangeSchema, { ...each, id: `added ${index}`, draftId }),
        ),
      ),
    );
  const expensesOf = (now: ReturnType<typeof draftWith>) =>
    budgetDocument(now.items.values(), now.listLines.values()).sections.find(
      ({ kind }) => kind === "expense",
    );

  it("adds it to the draft at the end of its kind, with its details under it, as one action", () => {
    const sync = draftSync();

    const itemId = draftEditor(sync, drafted).addItem(" Internet ", {
      ...internet,
      words: "Fibre\n\n Switch in March ",
    });

    expect(sync.changeDraft).toHaveBeenCalledTimes(1);
    expect(sync.changeDraft.mock.calls[0]?.[2]).toBe("adding “Internet” in “trying”");
    const now = draftWith(sync.changeDraft.mock.calls);
    expect(now.marks.get(itemId)).toBe("added");
    expect(now.items.get(itemId)).toMatchObject({
      title: "Internet",
      budgetKind: BudgetKind.EXPENSE,
      amount: 4500n,
      repeat: "FREQ=MONTHLY",
      date: "2026-12-20",
      paidByHand: true,
    });
    expect(expensesOf(now)?.lines.map(({ id }) => id)).toEqual(["Rent", itemId]);
    const details = [...now.listLines.values()]
      .filter(({ parentId }) => parentId === itemId)
      .sort(byPosition)
      .map(({ markdown }) => markdown);
    expect(details).toEqual(["Fibre", "Switch in March"]);
  });

  it("puts it where it's placed among its kind's lines", () => {
    const sync = draftSync();

    const itemId = draftEditor(sync, drafted).addItem("Water", { ...internet, position: "a" });

    const now = draftWith(sync.changeDraft.mock.calls);
    expect(expensesOf(now)?.lines.map(({ id }) => id)).toEqual([itemId, "Rent"]);
  });

  it("adds a Budget monthly, paid automatically and never due, and a Debt with its balance", () => {
    const sync = draftSync();
    const editor = draftEditor(sync, drafted);
    const weekly: RepeatRule = { frequency: "weekly", interval: 1, days: [] };
    const balance = { on: "2026-12-18", balance: 900_000n, rate: 450 };

    const food = editor.addItem("Food", {
      ...internet,
      budgetKind: BudgetKind.BUDGET,
      repeat: weekly,
    });
    const pay = editor.addItem("Pay", { ...internet, budgetKind: BudgetKind.INCOME });
    const loan = editor.addItem("Car loan", {
      ...internet,
      budgetKind: BudgetKind.DEBT,
      statement: balance,
    });
    const gym = editor.addItem("Gym", { ...internet, statement: balance });

    const now = draftWith(sync.changeDraft.mock.calls);
    expect(now.items.get(food)).toMatchObject({ repeat: budgetRule, date: "", paidByHand: false });
    expect(now.items.get(pay)).toMatchObject({ date: "2026-12-20", paidByHand: false });
    const statements = [...now.debtStatements.values()];
    expect(statements).toEqual([expect.objectContaining({ itemId: loan, ...balance })]);
    expect(statements.some(({ itemId }) => itemId === gym)).toBe(false);
  });
});

describe("openDraft", () => {
  it("tells whoever listens when the device opens a draft or goes back to the plan, once each", () => {
    const heard: (string | null)[] = [];
    const stop = openDraft.subscribe(() => heard.push(openDraft.get()));

    openDraft.set("Cheaper");
    openDraft.set("Cheaper");
    openDraft.set(null);
    stop();
    openDraft.set("Later");
    openDraft.set(null);

    expect(heard).toEqual(["Cheaper", null]);
  });
});

describe("the draft open on the device", () => {
  const plan = planOf([bill("Rent")]);
  const budgetWith = (...drafts: BudgetDraft[]): BudgetState => ({
    ...plan,
    drafts: new Map(drafts.map((each) => [each.id, each])),
    draftChanges: new Map([
      ["remove", change("Rent", { draftId: "Cheaper", change: BudgetDraftChangeKind.REMOVE })],
    ]),
    versions: new Map(),
  });
  const cheaper = draft("Cheaper");
  const madeThePlan = draft("Cheaper", { closedAt: timestampFromMs(0) });

  it("is laid over the plan while it's open", () => {
    const drafted = draftedOf(budgetWith(cheaper), "Cheaper");

    expect(drafted?.draft.name).toBe("Cheaper");
    expect(drafted?.marks.get("Rent")).toBe("removed");
  });

  it("is none once it's made the plan or thrown away, or while none is open", () => {
    expect(draftedOf(budgetWith(madeThePlan), "Cheaper")).toBeNull();
    expect(draftedOf(budgetWith(), "Cheaper")).toBeNull();
    expect(draftedOf(budgetWith(cheaper), null)).toBeNull();
    expect(draftedOf(null, "Cheaper")).toBeNull();
  });

  it("gives what an editor changes: the plan, or the draft as it is now", () => {
    const budget = budgetWith(cheaper);
    const sync = { changeDraft: vi.fn(), undoDraftStatement: vi.fn() };
    const drafted = draftedOf(budget, "Cheaper");
    if (!drafted) throw new Error("No draft");
    const planSync = {
      addBudgetItem: vi.fn(),
      editList: vi.fn(),
      setAmount: vi.fn(),
      setPaidByHand: vi.fn(),
      setBudgetRepeat: vi.fn(),
      setBudgetDate: vi.fn(),
      setBudgetKind: vi.fn(),
      setDebtStatement: vi.fn(),
      deleteDebtStatement: vi.fn(),
    };

    const since: BudgetState = {
      ...budget,
      items: new Map([["Rent", bill("Rent", { amount: 1500n })]]),
    };

    expect(budgetNow(since, planEditor(planSync, space.id))).toBe(since);
    expect(budgetNow(since, draftEditor(sync, drafted))?.items.get("Rent")?.amount).toBe(1500n);
    expect(budgetNow(budgetWith(madeThePlan), draftEditor(sync, drafted))).toBeNull();
  });
});
