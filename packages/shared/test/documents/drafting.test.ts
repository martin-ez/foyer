import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  change,
  changeAmount,
  changeOwed,
  inDraft,
  layDraft,
  moveToKind,
  newBudgetHeading,
  newBudgetItem,
  openDrafts,
  readBudget,
  undoInDraft,
  workOutDebt,
} from "@foyer/shared/documents";
import { BudgetKind, DebtStatementSchema } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  type BudgetDraftChange,
  BudgetDraftChangeKind,
  BudgetDraftChangeSchema,
  BudgetDraftSchema,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { type Item, ItemSchema, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";

const { ADD, EDIT, REMOVE } = BudgetDraftChangeKind;
const { INCOME, DEBT, SUBSCRIPTION, BUDGET } = BudgetKind;
const today = "2026-12-22";

type Values = Omit<MessageInitShape<typeof ItemSchema>, "$typeName" | "budget">;

const item = (id: string, kind: BudgetKind, amount: number, values: Values = {}): Item =>
  create(ItemSchema, {
    ...{ id, title: id, parentId: "budget", position: "V", repeat: "FREQ=MONTHLY" },
    repeatFrom: RepeatFrom.SCHEDULE,
    ...(kind === BUDGET ? {} : { when: { starts: "2027-01-05" } }),
    ...values,
    budget: { kind, amount: BigInt(amount) },
  });

const plan = {
  items: [
    item("salary", INCOME, 1_000_00),
    item("gym", SUBSCRIPTION, 36_99),
    item("music", SUBSCRIPTION, 11_99, { when: { starts: "2026-10-05" } }),
    item("card", DEBT, 100_00),
  ],
  lines: [
    create(LineSchema, {
      ...{ id: "fun", parentId: "budget", text: "Fun", position: "A" },
      ...{ kind: LineKind.HEADING, budgetKind: SUBSCRIPTION },
    }),
    create(LineSchema, { id: "note", parentId: "gym", text: "Till June", kind: LineKind.TEXT }),
  ],
  statements: [
    create(DebtStatementSchema, {
      ...{ id: "a", itemId: "card", on: today, balance: 1_000_00n, rate: 0 },
      setAt: timestampFromMs(5),
    }),
  ],
};

type Target = MessageInitShape<typeof BudgetDraftChangeSchema>["target"];

const does = (
  targetId: string,
  kind: BudgetDraftChangeKind,
  target: NonNullable<Target>,
  draftId = "draft",
): BudgetDraftChange =>
  create(BudgetDraftChangeSchema, { id: targetId, draftId, targetId, change: kind, target });

const lay = (...changes: BudgetDraftChange[]) => layDraft("budget", plan, "draft", changes, today);
const itemIn = (laid: ReturnType<typeof lay>, id: string) =>
  laid.items.find((each) => each.id === id);

describe("a draft laid over the plan", () => {
  it("changes only what it says, and nothing in the plan", () => {
    const laid = lay(
      does("gym", EDIT, { case: "item", value: { amount: 20_00n } }),
      does("fun", EDIT, { case: "line", value: { text: "Leisure" } }),
    );
    expect(itemIn(laid, "gym")).toMatchObject({ title: "gym", budget: { amount: 20_00n } });
    expect(laid.lines[0]).toMatchObject({ text: "Leisure", budgetKind: SUBSCRIPTION });
    expect([...laid.marks]).toEqual([
      ["gym", "changed"],
      ["fun", "changed"],
    ]);
    expect(laid.changes).toBe(2);
    expect(plan.items[1]?.budget?.amount).toBe(36_99n);
    expect(itemIn(laid, "salary")).toBe(plan.items[0]);
  });

  it("doesn't count what it sets as the plan already has it", () => {
    const laid = lay(
      does("gym", EDIT, { case: "item", value: { amount: 36_99n, title: "gym", task: false } }),
      does("fun", EDIT, { case: "line", value: { text: "Fun" } }),
      does("music", EDIT, { case: "item", value: { title: "music", amount: 10_99n } }),
    );
    expect(laid).toMatchObject({ changes: 1, dropped: 0 });
    expect([...laid.marks]).toEqual([["music", "changed"]]);
  });

  it("keeps what it takes out in place, which then comes to nothing", () => {
    const laid = lay(does("gym", REMOVE, { case: "item", value: {} }));
    const removed = new Set([...laid.marks.keys()]);
    const reading = readBudget("budget", laid, today, removed);
    const subscriptions = reading.sections.find(({ kind }) => kind === SUBSCRIPTION);
    expect(subscriptions?.rows.map(({ id }) => id)).toContain("gym");
    expect(subscriptions?.sum).toBe(11_99);
  });

  it("counts an added item once, with the lines in its document", () => {
    const value = { kind: SUBSCRIPTION, title: "News", repeat: "FREQ=MONTHLY", position: "Z" };
    const laid = lay(
      does("news", ADD, { case: "item", value: { ...value, amount: 5_00n, due: "2027-01-01" } }),
      does("why", ADD, { case: "line", value: { parentId: "news", text: "Try it" } }),
      does("kids", ADD, {
        ...{ case: "line" },
        value: { kind: LineKind.HEADING, text: "Kids", position: "z", budgetKind: SUBSCRIPTION },
      }),
    );
    expect(laid.changes).toBe(2);
    expect(itemIn(laid, "news")).toMatchObject({
      ...{ title: "News", parentId: "budget", when: { starts: "2027-01-01" } },
      budget: { kind: SUBSCRIPTION, amount: 5_00n },
    });
    expect(laid.lines.find(({ id }) => id === "why")).toMatchObject({ parentId: "news" });
    expect(laid.lines.find(({ id }) => id === "kids")).toMatchObject({ parentId: "budget" });
  });

  it("says how many changes have nothing left to change, and leaves out other drafts'", () => {
    const laid = lay(
      does("gone", EDIT, { case: "item", value: { amount: 1n } }),
      does("gym", EDIT, { case: "item", value: { amount: 1n } }, "another"),
    );
    expect(laid).toMatchObject({ changes: 0, dropped: 1 });
    expect(laid.marks.size).toBe(0);
  });

  it("shows a bill it makes paid by hand on its next date, not one that passed", () => {
    const laid = lay(does("music", EDIT, { case: "item", value: { task: true } }));
    expect(itemIn(laid, "music")).toMatchObject({ task: true, when: { starts: "2027-01-05" } });
  });

  it("takes what another kind can't keep", () => {
    const laid = lay(does("gym", EDIT, { case: "item", value: { kind: BUDGET } }));
    expect(itemIn(laid, "gym")?.when).toBe(undefined);
    expect(itemIn(laid, "gym")).toMatchObject({ budget: { kind: BUDGET, amount: 36_99n } });
  });

  it("has a Debt's statement over every other", () => {
    const statement = { on: today, balance: 500_00n };
    const laid = lay(does("card", EDIT, { case: "item", value: { statement } }));
    const card = itemIn(laid, "card");
    expect(card && workOutDebt(card, laid.statements, today)?.balance).toBe(500_00);
  });
});

describe("a change made in a draft", () => {
  const isItem = (id: string) => plan.items.some((each) => each.id === id);
  const drafted = (changes: Parameters<typeof inDraft>[2]) =>
    inDraft("budget", "draft", changes, isItem);

  it("is one change for each item or line, with every value it sets", () => {
    const [gym] = plan.items.slice(1);
    if (!gym) throw new Error("There's no gym.");
    const section = { budgetId: "budget", kind: BUDGET, rows: [] };
    const row = { is: "item" as const, id: "gym", position: gym.position, item: gym };
    const changes = [...moveToKind([row], section, null, today), ...changeAmount("gym", 5_00)];
    expect(drafted(changes)).toMatchObject([
      {
        case: "draftChange",
        value: {
          ...{ draftId: "draft", targetId: "gym", change: EDIT },
          target: { case: "item", value: { kind: BUDGET, amount: 5_00n, position: "V" } },
        },
      },
    ]);
  });

  it("adds items and headings, which can change in the same go", () => {
    const section = { budgetId: "budget", kind: SUBSCRIPTION, rows: [] };
    const made = newBudgetItem(section, null, today);
    const heading = newBudgetHeading(section, null, "Kids");
    const [news, kids] = drafted([
      ...made.changes,
      ...changeAmount(made.id, 5_00),
      ...heading.changes,
    ]);
    expect(news).toMatchObject({
      value: {
        ...{ targetId: made.id, change: ADD },
        target: { case: "item", value: { amount: 5_00n, due: "2027-01-01", task: false } },
      },
    });
    expect(kids).toMatchObject({
      value: {
        ...{ targetId: heading.id, change: ADD },
        target: { case: "line", value: { text: "Kids", parentId: "", budgetKind: SUBSCRIPTION } },
      },
    });
  });

  it("writes, moves and takes out lines, and takes out items", () => {
    const changes = [
      change({ case: "lineSetText", value: { lineId: "note", text: "Till May" } }),
      change({ case: "move", value: { id: "note", parentId: "gym", position: "W" } }),
      change({ case: "delete", value: { id: "fun" } }),
      change({ case: "delete", value: { id: "gym" } }),
    ];
    expect(drafted(changes)).toMatchObject([
      {
        value: {
          ...{ targetId: "note", change: EDIT },
          target: { case: "line", value: { text: "Till May", position: "W" } },
        },
      },
      { value: { targetId: "fun", change: REMOVE, target: { case: "line" } } },
      { value: { targetId: "gym", change: REMOVE, target: { case: "item" } } },
    ]);
  });

  it("sets a Debt's statement, and takes back only its own", () => {
    const [, , , card] = plan.items;
    if (!card) throw new Error("There's no card.");
    const { changes } = changeOwed(card, plan.statements, { balance: 1_00 }, today);
    expect(drafted(changes)).toMatchObject([
      { value: { target: { value: { statement: { on: today, balance: 1_00n } } } } },
    ]);
    const statement = { on: today, balance: 1_00n };
    const laid = lay(does("card", EDIT, { case: "item", value: { statement } }));
    const takesBack = (statementId = "") =>
      drafted([change({ case: "debtDeleteStatement", value: { statementId } })]);
    expect(takesBack(laid.statements.at(-1)?.id)).toMatchObject([
      { case: "draftUndoStatement", value: { draftId: "draft", itemId: "card" } },
    ]);
    expect(takesBack("a")).toEqual([]);
  });

  it("leaves out what a draft can't hold", () => {
    const tick = { tickId: "t", itemId: "gym", occurrence: today, today };
    expect(drafted([change({ case: "itemTick", value: tick })])).toEqual([]);
  });

  it("is taken back for one item or line", () => {
    expect(undoInDraft("draft", "gym")).toMatchObject([
      { case: "draftUndoChange", value: { draftId: "draft", targetId: "gym" } },
    ]);
  });
});

describe("the open drafts", () => {
  it("are those that aren't the plan yet, the oldest first", () => {
    const draft = (id: string, madeAt: number, closedAt?: number) =>
      create(BudgetDraftSchema, {
        ...{ id, name: id, madeAt: timestampFromMs(madeAt) },
        ...(closedAt === undefined ? {} : { closedAt: timestampFromMs(closedAt) }),
      });
    const drafts = openDrafts([draft("c", 3), draft("b", 2, 4), draft("a", 1)]);
    expect(drafts.map(({ id }) => id)).toEqual(["a", "c"]);
  });
});
