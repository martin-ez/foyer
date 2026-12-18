import { create } from "@bufbuild/protobuf";
import { type BudgetKindName, budgetKindName, budgetKindNamed } from "@foyer/shared";
import {
  type BudgetDraftItem,
  BudgetDraftItemSchema,
  type BudgetDraftLine,
  BudgetDraftLineSchema,
  BudgetDraftStatementSchema,
} from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import { BudgetKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";

/** The fields of a budget item that a draft sets, as the household stores them in JSON. */
export type StoredItemFields = {
  title?: string;
  budget_kind?: BudgetKindName;
  amount?: number;
  repeat?: string;
  date?: string;
  paid_by_hand?: boolean;
  position?: string;
  statement?: StoredStatement;
};

/** A Debt's balance on a day and its rate from then, which a draft sets, as stored in JSON. */
export type StoredStatement = { on: string; balance: number; rate?: number };

/** The fields of a line that a draft sets, as the household stores them in JSON. */
export type StoredLineFields = {
  markdown?: string;
  position?: string;
  parent_id?: string;
  budget_kind?: BudgetKindName;
};

/** The fields a draft sets, as stored, or why they can't be: a kind that names none. */
export function storedItemFields(item: BudgetDraftItem): StoredItemFields | { problem: string } {
  const stored: StoredItemFields = {};
  if (item.title !== undefined) stored.title = item.title.trim();
  if (item.budgetKind !== undefined) {
    const kind = budgetKindName(item.budgetKind);
    if (!kind) return { problem: needsKind };
    stored.budget_kind = kind;
  }
  if (item.amount !== undefined) stored.amount = Number(item.amount);
  if (item.repeat !== undefined) stored.repeat = item.repeat;
  if (item.date !== undefined) stored.date = item.date;
  if (item.paidByHand !== undefined) stored.paid_by_hand = item.paidByHand;
  if (item.position !== undefined) stored.position = item.position;
  if (item.statement) {
    const { on, balance, rate } = item.statement;
    stored.statement = { on, balance: Number(balance), ...(rate === undefined ? {} : { rate }) };
  }
  return stored;
}

/** The fields of a line a draft sets, as stored, or why they can't be: a kind that names none. */
export function storedLineFields(line: BudgetDraftLine): StoredLineFields | { problem: string } {
  const stored: StoredLineFields = {};
  if (line.markdown !== undefined) stored.markdown = line.markdown;
  if (line.position !== undefined) stored.position = line.position;
  if (line.parentId !== "") stored.parent_id = line.parentId;
  if (line.budgetKind !== BudgetKind.UNSPECIFIED) {
    const kind = budgetKindName(line.budgetKind);
    if (!kind) return { problem: needsKind };
    stored.budget_kind = kind;
  }
  return stored;
}

/** The fields of a budget item a draft sets, as devices receive them. */
export function draftItemOf(stored: StoredItemFields): BudgetDraftItem {
  const { statement } = stored;
  return create(BudgetDraftItemSchema, {
    ...(stored.title === undefined ? {} : { title: stored.title }),
    ...(stored.budget_kind ? { budgetKind: budgetKindNamed(stored.budget_kind) } : {}),
    ...(stored.amount === undefined ? {} : { amount: BigInt(stored.amount) }),
    ...(stored.repeat === undefined ? {} : { repeat: stored.repeat }),
    ...(stored.date === undefined ? {} : { date: stored.date }),
    ...(stored.paid_by_hand === undefined ? {} : { paidByHand: stored.paid_by_hand }),
    ...(stored.position === undefined ? {} : { position: stored.position }),
    ...(statement
      ? {
          statement: create(BudgetDraftStatementSchema, {
            on: statement.on,
            balance: BigInt(statement.balance),
            ...(statement.rate === undefined ? {} : { rate: statement.rate }),
          }),
        }
      : {}),
  });
}

/** The fields of a line a draft sets, as devices receive them. */
export function draftLineOf(stored: StoredLineFields): BudgetDraftLine {
  return create(BudgetDraftLineSchema, {
    ...(stored.markdown === undefined ? {} : { markdown: stored.markdown }),
    ...(stored.position === undefined ? {} : { position: stored.position }),
    parentId: stored.parent_id ?? "",
    budgetKind: stored.budget_kind ? budgetKindNamed(stored.budget_kind) : BudgetKind.UNSPECIFIED,
  });
}

const needsKind = "A budget item must be Income, an Expense, a Debt, a Subscription or a Budget.";
