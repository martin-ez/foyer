import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { type ChangeValue, takesBackInDraft } from "@foyer/shared/documents";
import { BudgetItemSchema, BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  type BudgetDraftChange,
  BudgetDraftChangeKind,
  BudgetDraftChangeSchema,
  type BudgetDraftItemSchema,
  type BudgetDraftLineSchema,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { ItemSchema, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";

const { ADD, EDIT, REMOVE } = BudgetDraftChangeKind;
const { EXPENSE, INCOME, DEBT, SUBSCRIPTION, BUDGET } = BudgetKind;

type ItemValues = MessageInitShape<typeof BudgetDraftItemSchema>;
type LineValues = MessageInitShape<typeof BudgetDraftLineSchema>;

const planned = (id: string, kind: BudgetKind) =>
  create(ItemSchema, {
    ...{ id, title: id, position: "V", repeat: "FREQ=MONTHLY", repeatFrom: RepeatFrom.SCHEDULE },
    ...(kind === BUDGET ? {} : { when: { starts: "2027-01-05" } }),
    budget: create(BudgetItemSchema, { kind, amount: 85_00n }),
  });

const plan = new Map(
  [
    planned("phone", EXPENSE),
    planned("salary", INCOME),
    planned("card", DEBT),
    planned("food", BUDGET),
  ].map((item) => [item.id, item]),
);

const held = (
  targetId: string,
  change: BudgetDraftChangeKind,
  target: MessageInitShape<typeof BudgetDraftChangeSchema>["target"],
  draftId = "draft",
) => create(BudgetDraftChangeSchema, { draftId, targetId, change, target });

const item = (targetId: string, value: ItemValues, change = EDIT) =>
  held(targetId, change, { case: "item", value });
const line = (targetId: string, value: LineValues, change = EDIT) =>
  held(targetId, change, { case: "line", value });

type Drafted = BudgetDraftChange[];

const back = (id: string, before: Drafted, after: Drafted, now: Drafted) =>
  takesBackInDraft("draft", [id], before, after)(now, plan);

const undoes = (targetId: string): ChangeValue =>
  expect.objectContaining({
    case: "draftUndoChange",
    value: expect.objectContaining({ draftId: "draft", targetId }),
  });

const valuesSetBy = (each: ChangeValue | undefined) => {
  if (each?.case !== "draftChange") return each?.case;
  const { targetId, change, target } = each.value;
  const set = Object.entries(target.value ?? {}).filter(
    ([name, value]) => !name.startsWith("$") && value !== undefined,
  );
  return { targetId, change, ...Object.fromEntries(set) };
};

describe("taking back what someone did in a draft", () => {
  it("keeps what someone else set in the same item since", () => {
    const [undo, ...left] =
      back(
        "phone",
        [],
        [item("phone", { amount: 60_00n })],
        [item("phone", { amount: 60_00n, title: "Mobile" })],
      ) ?? [];
    expect(undo).toEqual(undoes("phone"));
    expect(left.map(valuesSetBy)).toEqual([{ targetId: "phone", change: EDIT, title: "Mobile" }]);
  });

  it("only undoes the change when it was all the draft did to the item", () => {
    const after = [item("phone", { amount: 60_00n })];
    expect(back("phone", [], after, after)).toEqual([undoes("phone")]);
  });

  it("only sets again what the draft had set before", () => {
    const left = back(
      "phone",
      [item("phone", { amount: 70_00n, position: "B" })],
      [item("phone", { amount: 60_00n, position: "B" })],
      [item("phone", { amount: 60_00n, position: "B", title: "Mobile" })],
    );
    expect(left?.map(valuesSetBy)).toEqual([{ targetId: "phone", change: EDIT, amount: 70_00n }]);
  });

  it("puts back what it took out, with what the draft did to it before", () => {
    const [undo, ...left] =
      back(
        "phone",
        [item("phone", { amount: 60_00n })],
        [item("phone", {}, REMOVE)],
        [item("phone", {}, REMOVE)],
      ) ?? [];
    expect(undo).toEqual(undoes("phone"));
    expect(left.map(valuesSetBy)).toEqual([{ targetId: "phone", change: EDIT, amount: 60_00n }]);
  });

  it("takes out what it added, unless someone renamed it", () => {
    const news = { title: "News", kind: SUBSCRIPTION, repeat: "FREQ=MONTHLY", due: "2027-01-01" };
    const after = [item("news", { ...news, title: "" }, ADD)];
    expect(back("news", [], after, after)).toEqual([undoes("news")]);
    expect(back("news", [], after, [item("news", news, ADD)])).toBeNull();
  });

  it("takes out a heading it added, unless someone wrote in it", () => {
    const heading = { budgetKind: EXPENSE, kind: LineKind.HEADING, text: "", position: "V" };
    const after = [line("kids", heading, ADD)];
    expect(back("kids", [], after, after)).toEqual([undoes("kids")]);
    expect(back("kids", [], after, [line("kids", { ...heading, text: "Kids" }, ADD)])).toBeNull();
  });

  it("adds again what it took out of the draft, with the lines in its document", () => {
    const news = { title: "News", kind: SUBSCRIPTION, repeat: "FREQ=MONTHLY", due: "2027-01-01" };
    const why = { parentId: "news", kind: LineKind.TEXT, text: "Try it", position: "V" };
    const left = back("news", [line("why", why, ADD), item("news", news, ADD)], [], []);
    expect(left?.map(valuesSetBy)).toMatchObject([
      { targetId: "news", change: ADD, ...news },
      { targetId: "why", change: ADD, ...why },
    ]);
  });

  it("keeps the lines someone added in the item's document since", () => {
    const why = { parentId: "phone", kind: LineKind.TEXT, text: "Till June", position: "V" };
    const after = [item("phone", { amount: 60_00n })];
    const [undo, ...left] = back("phone", [], after, [...after, line("why", why, ADD)]) ?? [];
    expect(undo).toEqual(undoes("phone"));
    expect(left.map(valuesSetBy)).toMatchObject([{ targetId: "why", change: ADD, ...why }]);
  });

  it("puts back a line's words beside its new place", () => {
    const [undo, ...left] =
      back(
        "fun",
        [],
        [line("fun", { text: "Leisure" })],
        [line("fun", { text: "Leisure", position: "C" })],
      ) ?? [];
    expect(undo).toEqual(undoes("fun"));
    expect(left.map(valuesSetBy)).toMatchObject([{ targetId: "fun", change: EDIT, position: "C" }]);
    expect(valuesSetBy(left[0])).not.toHaveProperty("text");
  });

  it("looks only at its own draft", () => {
    const after = [item("phone", { amount: 60_00n })];
    const others = held("phone", REMOVE, { case: "item", value: {} }, "another");
    expect(back("phone", [], after, [...after, others])).toEqual([undoes("phone")]);
  });
});

describe("what someone did in a draft that can't be taken back", () => {
  const statement = { on: "2026-12-22", balance: 4_000_00n };

  it("is what someone else changed too, took out or put back as planned", () => {
    const after = [item("phone", { amount: 60_00n })];
    expect(back("phone", [], after, [item("phone", { amount: 70_00n })])).toBeNull();
    expect(back("phone", [], after, [item("phone", {}, REMOVE)])).toBeNull();
    expect(back("phone", [], after, [])).toBeNull();
    const removed = [item("phone", {}, REMOVE)];
    expect(back("phone", [], removed, [item("phone", { title: "Mobile" })])).toBeNull();
  });

  it("is a Debt's statement once there's another", () => {
    const after = [item("card", { statement })];
    const same = [item("card", { statement: { ...statement }, amount: 90_00n })];
    const other = [item("card", { statement: { ...statement, balance: 3_000_00n } })];
    expect(back("card", [], after, same)?.map(valuesSetBy)).toEqual([
      "draftUndoChange",
      { targetId: "card", change: EDIT, amount: 90_00n },
    ]);
    expect(back("card", [], after, other)).toBeNull();
  });

  it("is how often something comes once its date has moved", () => {
    const after = [item("phone", { repeat: "FREQ=WEEKLY" })];
    const now = [item("phone", { repeat: "FREQ=WEEKLY", due: "2027-01-08" })];
    expect(back("phone", [], after, now)).toBeNull();
  });

  it("is a kind when the one before couldn't hold what was set since", () => {
    const toDebt = [item("phone", { kind: DEBT, position: "B" })];
    expect(
      back("phone", [], toDebt, [item("phone", { kind: DEBT, position: "B", statement })]),
    ).toBeNull();
    const toExpense = [item("salary", { kind: EXPENSE, position: "B" })];
    expect(
      back("salary", [], toExpense, [item("salary", { kind: EXPENSE, position: "B", task: true })]),
    ).toBeNull();
    const moved = [item("phone", { kind: SUBSCRIPTION, position: "B" })];
    const dated = [item("phone", { kind: SUBSCRIPTION, position: "B", due: "2027-01-15" })];
    expect(back("phone", [], moved, dated)?.map(valuesSetBy)).toEqual([
      "draftUndoChange",
      { targetId: "phone", change: EDIT, due: "2027-01-15" },
    ]);
  });

  it("is what it did to something deleted from the plan", () => {
    const after = [item("gone", { amount: 60_00n, title: "Gone" })];
    expect(back("gone", [item("gone", { title: "Gone" })], after, after)).toBeNull();
  });
});
