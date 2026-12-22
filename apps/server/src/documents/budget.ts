import {
  asBudgetKind,
  type BudgetItemValue,
  budgetItemProblem,
  debtBalanceProblem,
  debtRateProblem,
  isId,
  isIsoDate,
} from "@foyer/shared/documents";
import {
  BudgetKind,
  type BudgetSetAmount,
  type BudgetSetKind,
  type DebtDeleteStatement,
  type DebtSetStatement,
} from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { type Act, finds, first, insert, refuse, refuseFor, wins } from "./act";
import {
  itemFor,
  markGone,
  type StoredItem,
  setAtOf,
  storedItem,
  whenColumns,
  whenOf,
  write,
} from "./things";

/** Why changes to budget items and statements are refused. */
export const budgetRefusals = {
  notBudgetItem: "That isn't a budget item.",
  onlyDebts: "Only a Debt has statements.",
} as const;

/** Makes an item just added to the Budget a budget item, refusing one the Budget can't hold. */
export function addBudgetItem(act: Act, itemId: string, kind: BudgetKind, amount: number): void {
  insert(act.sql, "budget_items", { item_id: itemId, kind, amount });
  const item = storedItem(act.sql, itemId);
  if (item) refuseFor(budgetItemProblem(budgetValueOf(act.sql, item)));
}

/** Refuses values that would leave a budget item something the Budget can't hold. Takes any item,
 *  and refuses nothing for one elsewhere. */
export function refuseInBudget(act: Act, item: StoredItem, values: Partial<BudgetItemValue>): void {
  if (item.space_kind !== SpaceKind.BUDGET) return;
  refuseFor(budgetItemProblem({ ...budgetValueOf(act.sql, item), ...values }));
}

/** Changes how much a budget item comes to, or clears it with 0. */
export function setAmount(act: Act, change: BudgetSetAmount): void {
  const item = budgetItemFor(act, change.itemId);
  if (!item) return;
  const amount = Number(change.amount);
  refuseInBudget(act, item, { amount });
  const setAt = setAtOf(item);
  if (!wins(act, setAt, "amount")) return;
  act.sql.exec("UPDATE budget_items SET amount = ? WHERE item_id = ?", amount, item.id);
  write(act, "items", item.id, setAt, {});
}

/** Changes what a budget item is, with what its new kind can't keep. */
export function setBudgetKind(act: Act, change: BudgetSetKind): void {
  const item = budgetItemFor(act, change.itemId);
  if (!item) return;
  if (change.due !== "" && !isIsoDate(change.due))
    refuse("A due date is a day, as in “2026-12-22”.");
  const was = budgetValueOf(act.sql, item);
  if (change.due !== "" && was.when) refuse("It has a due date already.");
  const value = asBudgetKind(was, change.kind, change.due);
  refuseFor(budgetItemProblem(value));
  const setAt = setAtOf(item);
  if (!wins(act, setAt, "kind")) return;
  act.sql.exec("UPDATE budget_items SET kind = ? WHERE item_id = ?", value.kind, item.id);
  write(act, "items", item.id, setAt, {
    ...whenColumns(value.when),
    task: value.task ? 1 : 0,
    repeat: value.repeat,
  });
}

/** Adds a Debt's statement. */
export function setStatement(act: Act, change: DebtSetStatement): void {
  if (!isId(change.statementId)) refuse("A statement's id must be a UUID version 7.");
  refuseFor(statementProblem(change));
  const item = budgetItemFor(act, change.itemId);
  if (!item) return;
  if (budgetValueOf(act.sql, item).kind !== BudgetKind.DEBT) refuse(budgetRefusals.onlyDebts);
  const used =
    finds(act.sql, "SELECT 1 FROM debt_statements WHERE id = ?", change.statementId) ||
    wasDeleted(act, change.statementId);
  if (used) refuse("A statement with this id already exists.");
  insert(act.sql, "debt_statements", {
    id: change.statementId,
    item_id: item.id,
    on_day: change.on,
    balance: Number(change.balance),
    rate: change.rate ?? null,
    set_by: act.memberId,
    set_at: act.at,
    seq: act.seq,
  });
}

/** Deletes a statement, whoever set it. */
export function deleteStatement(act: Act, change: DebtDeleteStatement): void {
  const statement = first<{ item_id: string }>(
    act.sql,
    "SELECT item_id FROM debt_statements WHERE id = ?",
    change.statementId,
  );
  if (!statement) {
    if (!wasDeleted(act, change.statementId)) refuse("There's no such statement.");
    return;
  }
  const item = budgetItemFor(act, statement.item_id);
  if (!item) return;
  act.sql.exec("DELETE FROM debt_statements WHERE id = ?", change.statementId);
  markGone(act, RowKind.DEBT_STATEMENT, [change.statementId], item);
}

/** Why a Debt can't have a statement like this, as a sentence, or null if it can. */
export function statementProblem(statement: {
  on: string;
  balance: bigint;
  rate?: number | undefined;
}): string | null {
  if (!isIsoDate(statement.on)) return "A statement is of a day, as in “2026-12-01”.";
  const { rate } = statement;
  return (
    debtBalanceProblem(statement.balance) ?? (rate === undefined ? null : debtRateProblem(rate))
  );
}

/** What the Budget holds for one of its items. */
export function budgetValueOf(sql: SqlStorage, item: StoredItem): BudgetItemValue {
  const { kind, amount } = sql
    .exec<{ kind: BudgetKind; amount: number }>(
      "SELECT kind, amount FROM budget_items WHERE item_id = ?",
      item.id,
    )
    .one();
  return {
    kind,
    amount,
    task: item.task !== 0,
    when: whenOf(item),
    repeat: item.repeat,
    repeatFrom: item.repeat_from,
  };
}

function budgetItemFor(act: Act, id: string): StoredItem | null {
  const item = itemFor(act, id);
  if (!item) return null;
  const isOne = item.space_kind === SpaceKind.BUDGET && item.parent_id !== null;
  return isOne ? item : refuse(budgetRefusals.notBudgetItem);
}

function wasDeleted(act: Act, statementId: string): boolean {
  return finds(
    act.sql,
    `SELECT 1 FROM gone WHERE kind = ${RowKind.DEBT_STATEMENT} AND id = ?`,
    statementId,
  );
}
