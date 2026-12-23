import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { type BudgetKindName, budgetKindName, budgetRule, canBePaidByHand } from "@foyer/shared";
import { latestStatements } from "@foyer/shared/documents";
import { BudgetPlanSchema as TodaysPlanSchema } from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import { BudgetKind, DebtStatementSchema } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  BudgetDraftChangeKind,
  type BudgetDraftItem,
  BudgetDraftItemSchema,
  BudgetDraftLineSchema,
  BudgetPlanSchema,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { ItemSchema, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { StoredItemFields, StoredLineFields } from "../draft-fields";
import { bufferOf, type NewDraftChange } from "./rows";
import { budgetHeadingFrom, lineFrom } from "./text";
import type { TodaysDraftChange, TodaysHousehold } from "./today";

const kinds: Record<BudgetKindName, BudgetKind> = {
  income: BudgetKind.INCOME,
  expense: BudgetKind.EXPENSE,
  debt: BudgetKind.DEBT,
  subscription: BudgetKind.SUBSCRIPTION,
  budget: BudgetKind.BUDGET,
};

/** One of today's kinds of budget item as the new store has it. */
export function budgetKindFrom(name: BudgetKindName | null): BudgetKind {
  return name === null ? BudgetKind.UNSPECIFIED : kinds[name];
}

/** What a draft of today's does to an item or a line, as the new store has it. */
export function draftChangeFrom(
  change: TodaysDraftChange,
  { lines, draftChanges }: Pick<TodaysHousehold, "lines" | "draftChanges">,
): NewDraftChange {
  const { id, draft_id, target_id, target } = change;
  const of = { id, draft_id, target_id, target };
  if (change.change === "remove") {
    return { ...of, change: BudgetDraftChangeKind.REMOVE, fields: new ArrayBuffer(0) };
  }
  const kind = change.change === "add" ? BudgetDraftChangeKind.ADD : BudgetDraftChangeKind.EDIT;
  if (target === "item") {
    const fields = draftItemFrom(JSON.parse(change.fields) as StoredItemFields);
    const bytes = toBinary(BudgetDraftItemSchema, create(BudgetDraftItemSchema, fields));
    return { ...of, change: kind, fields: bufferOf(bytes) };
  }
  const { markdown, position, parent_id, budget_kind } = JSON.parse(
    change.fields,
  ) as StoredLineFields;
  const added = draftChanges.find(
    (each) => each.draft_id === draft_id && each.target_id === target_id && each.change === "add",
  );
  const planned = lines.find((line) => line.id === target_id);
  const atTop = added ? parent_id === undefined : planned?.parent_id === null;
  const words = markdown === undefined ? null : (atTop ? budgetHeadingFrom : lineFrom)(markdown);
  const fields = create(BudgetDraftLineSchema, {
    ...(words ? { kind: words.kind, text: words.text } : {}),
    ...(position === undefined ? {} : { position }),
    parentId: parent_id ?? "",
    budgetKind: budgetKindFrom(budget_kind ?? null),
  });
  return { ...of, change: kind, fields: bufferOf(toBinary(BudgetDraftLineSchema, fields)) };
}

function draftItemFrom(stored: StoredItemFields): Partial<BudgetDraftItem> {
  const { title, budget_kind, amount, repeat, date, paid_by_hand, position, statement } = stored;
  const neverByHand = budget_kind !== undefined && !canBePaidByHand(budget_kind);
  const task = neverByHand ? false : paid_by_hand;
  const isBudget = budget_kind === "budget";
  const due = isBudget ? "" : date;
  const rule = isBudget ? budgetRule : repeat;
  return {
    ...(title === undefined ? {} : { title }),
    ...(budget_kind === undefined ? {} : { kind: budgetKindFrom(budget_kind) }),
    ...(amount === undefined ? {} : { amount: BigInt(amount) }),
    ...(rule === undefined ? {} : { repeat: rule }),
    ...(due === undefined ? {} : { due }),
    ...(task === undefined ? {} : { task }),
    ...(position === undefined ? {} : { position }),
    ...(statement
      ? {
          statement: create(BudgetDraftItemSchema, {
            statement: {
              on: statement.on,
              balance: BigInt(statement.balance),
              ...(statement.rate === undefined ? {} : { rate: statement.rate }),
            },
          }).statement,
        }
      : {}),
  } as Partial<BudgetDraftItem>;
}

/** An earlier plan of today's, encoded as the new store keeps one. */
export function planFrom(plan: ArrayBuffer, budgetId: string): ArrayBuffer {
  const { items, lines, statements } = fromBinary(TodaysPlanSchema, new Uint8Array(plan));
  const converted = create(BudgetPlanSchema, {
    items: items.map((item) =>
      create(ItemSchema, {
        id: item.id,
        parentId: budgetId,
        spaceId: budgetId,
        position: item.position,
        title: item.title,
        task: item.paidByHand,
        ...(item.date === "" ? {} : { when: { starts: item.date } }),
        repeat: item.repeat || budgetRule,
        repeatFrom: RepeatFrom.SCHEDULE,
        createdBy: item.createdBy,
        ...(item.createdAt ? { createdAt: item.createdAt } : {}),
        budget: { kind: budgetKindFrom(budgetKindName(item.budgetKind)), amount: item.amount },
      }),
    ),
    lines: lines.map((line) => {
      const { kind, text } = (line.parentId === "" ? budgetHeadingFrom : lineFrom)(line.markdown);
      return create(LineSchema, {
        id: line.id,
        parentId: line.parentId || budgetId,
        spaceId: budgetId,
        position: line.position,
        kind,
        text,
        budgetKind: budgetKindFrom(budgetKindName(line.budgetKind)),
        createdBy: line.createdBy,
        ...(line.createdAt ? { createdAt: line.createdAt } : {}),
      });
    }),
    statements: latestStatements(
      statements.map(({ id, itemId, on, balance, rate, setBy, setAt }) =>
        create(DebtStatementSchema, {
          ...{ id, itemId, on, balance, setBy },
          ...(rate === undefined ? {} : { rate }),
          ...(setAt ? { setAt } : {}),
        }),
      ),
    ),
  });
  return bufferOf(toBinary(BudgetPlanSchema, converted));
}
