import {
  type BudgetKindName,
  budgetAmountProblem,
  budgetKindName,
  budgetRepeatProblem,
  budgetRule,
  canBePaidByHand,
  formatRepeat,
  hasDueDate,
  isIsoDate,
  parseRepeat,
} from "@foyer/shared";
import type {
  ItemCreate,
  ItemSetAmount,
  ItemSetBudgetKind,
  ItemSetPaidByHand,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Applied, isLater, type Setter } from "./changes";
import { itemFor } from "./items";
import { nextSeq, type RowKey } from "./rows";

/** What makes an item a budget item, as the household stores it: its kind, its amount in the
 *  currency's minor units, whether it's paid by hand, and its rule, as `formatRepeat` writes it. */
export type BudgetFields = {
  kind: BudgetKindName;
  amount: number;
  paidByHand: boolean;
  repeat: string;
};

/** Why changes refuse what doesn't fit a budget item, or the Budget space. */
export const budgetRefusals = {
  onlyBudgetItems: "The Budget space holds only budget items.",
  onlyInBudget: "A budget item lives in the Budget space.",
  onlyBudgetFields: "Only a budget item has an amount, how often it comes, and how it's paid.",
  noDescription: "A budget item has no description: its words are lines of its document.",
  notBudgetItem: "Only a budget item has an amount, a kind of budget item, and how it's paid.",
  movesNowhere: "Nothing moves into or out of the Budget space.",
  staysAtTop: "A budget item stays at the top of the Budget space's list.",
  nothingUnder: "Only lines go under a budget item.",
  alwaysDue: "A budget item always has a date it's next due.",
  budgetHasNoDate: "A Budget has no due date.",
  alwaysRepeats: "A budget item always says how often it comes.",
  followsSchedule: "A budget item's dates always follow its rule.",
  neverByHand: "Income and Budgets are never paid by hand.",
} as const;

const needsKind = "A budget item must be Income, an Expense, a Debt, a Subscription or a Budget.";

const badDueDate = "A budget item's due date must be a day, as in “2026-11-17”.";

/** The budget fields an ItemCreate gives a budget item, or why they don't fit one: a kind, an
 *  amount, a rule its kind can come by, and a due date for every kind but a Budget, which has
 *  none. Only an Expense, a Debt or a Subscription can be paid by hand. */
export function budgetFieldsIn(item: ItemCreate): BudgetFields | { problem: string } {
  const kind = budgetKindName(item.budgetKind);
  if (!kind) return { problem: needsKind };
  const problem = budgetAmountProblem(item.amount) ?? budgetRepeatProblem(kind, item.repeat);
  if (problem) return { problem };
  if (item.paidByHand && !canBePaidByHand(kind)) return { problem: budgetRefusals.neverByHand };
  if (hasDueDate(kind) && item.date === "") return { problem: budgetRefusals.alwaysDue };
  if (!hasDueDate(kind) && item.date !== "") return { problem: budgetRefusals.budgetHasNoDate };
  if (item.date !== "" && !isIsoDate(item.date)) return { problem: badDueDate };
  const rule = parseRepeat(item.repeat);
  if (!rule) return { problem: "Foyer can't count a budget item by this rule." };
  return {
    kind,
    amount: Number(item.amount),
    paidByHand: item.paidByHand,
    repeat: formatRepeat(rule),
  };
}

/** Changes how much a budget item the member sees comes to, unless a later change to it won.
 *  Changing a deleted item has no effect. */
export function setItemAmount(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: ItemSetAmount,
): Applied {
  const problem = budgetAmountProblem(change.amount);
  if (problem) return { refused: problem };
  const found = itemFor(sql, memberId, change.itemId);
  if (!("item" in found)) return found.applied;
  if (found.item.kind !== "budget") return { refused: budgetRefusals.notBudgetItem };

  const key: RowKey = { kind: "item", id: change.itemId };
  const last = { at: found.item.amount_at, changeId: found.item.amount_change_id };
  if (!isLater(setter, last)) return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  const seq = nextSeq(sql);
  sql.exec(
    "UPDATE items SET amount = ?, amount_at = ?, amount_change_id = ?, seq = ? WHERE id = ?",
    Number(change.amount),
    setter.at,
    setter.changeId,
    seq,
    change.itemId,
  );
  return { seq, changed: [key], unchanged: [] };
}

/** Changes whether a budget item the member sees is paid by hand, unless a later change to it won.
 *  Income and Budgets are never paid by hand. Changing a deleted item has no effect. */
export function setItemPaidByHand(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: ItemSetPaidByHand,
): Applied {
  const found = itemFor(sql, memberId, change.itemId);
  if (!("item" in found)) return found.applied;
  const { item } = found;
  if (item.kind !== "budget" || item.budget_kind === null) {
    return { refused: budgetRefusals.notBudgetItem };
  }
  if (change.paidByHand && !canBePaidByHand(item.budget_kind)) {
    return { refused: budgetRefusals.neverByHand };
  }

  const key: RowKey = { kind: "item", id: change.itemId };
  const last = { at: item.paid_by_hand_at, changeId: item.paid_by_hand_change_id };
  if (!isLater(setter, last)) return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE items SET paid_by_hand = ?, paid_by_hand_at = ?, paid_by_hand_change_id = ?, seq = ?
     WHERE id = ?`,
    change.paidByHand ? 1 : 0,
    setter.at,
    setter.changeId,
    seq,
    change.itemId,
  );
  return { seq, changed: [key], unchanged: [] };
}

/** Changes what a budget item the member sees is, unless a later change to it won. Becoming Income
 *  or a Budget makes it paid automatically, and becoming a Budget clears its date and makes it
 *  come monthly, whatever changed them last, as those kinds can't keep them. A Budget becoming
 *  another kind takes the change's date as when it's next due. Changing a deleted item has no
 *  effect. */
export function setItemBudgetKind(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: ItemSetBudgetKind,
): Applied {
  const kind = budgetKindName(change.budgetKind);
  if (!kind) return { refused: needsKind };
  if (change.date !== "" && !isIsoDate(change.date)) return { refused: badDueDate };
  const found = itemFor(sql, memberId, change.itemId);
  if (!("item" in found)) return found.applied;
  const { item } = found;
  if (item.kind !== "budget" || item.budget_kind === null) {
    return { refused: budgetRefusals.notBudgetItem };
  }

  const key: RowKey = { kind: "item", id: change.itemId };
  const last = { at: item.budget_kind_at, changeId: item.budget_kind_change_id };
  if (!isLater(setter, last)) return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  const gainsDate = !hasDueDate(item.budget_kind) && hasDueDate(kind);
  if (gainsDate && change.date === "") return { refused: budgetRefusals.alwaysDue };
  if (!gainsDate && change.date !== "") {
    return {
      refused: hasDueDate(kind)
        ? "Only a Budget becoming another kind takes a due date."
        : budgetRefusals.budgetHasNoDate,
    };
  }

  const latest = (at: number, changeId: string) =>
    isLater(setter, { at, changeId }) ? setter : { at, changeId };
  if (!canBePaidByHand(kind) && item.paid_by_hand !== 0) {
    const by = latest(item.paid_by_hand_at, item.paid_by_hand_change_id);
    sql.exec(
      `UPDATE items SET paid_by_hand = 0, paid_by_hand_at = ?, paid_by_hand_change_id = ?
       WHERE id = ?`,
      by.at,
      by.changeId,
      change.itemId,
    );
  }
  if (!hasDueDate(kind)) {
    const dated = latest(item.date_at, item.date_change_id);
    const ruled = latest(item.repeat_at, item.repeat_change_id);
    sql.exec(
      `UPDATE items SET date = NULL, date_at = ?, date_change_id = ?, repeat = ?, repeat_at = ?,
         repeat_change_id = ?
       WHERE id = ?`,
      dated.at,
      dated.changeId,
      budgetRule,
      ruled.at,
      ruled.changeId,
      change.itemId,
    );
  } else if (gainsDate) {
    const dated = latest(item.date_at, item.date_change_id);
    sql.exec(
      "UPDATE items SET date = ?, date_at = ?, date_change_id = ? WHERE id = ?",
      change.date,
      dated.at,
      dated.changeId,
      change.itemId,
    );
  }
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE items SET budget_kind = ?, budget_kind_at = ?, budget_kind_change_id = ?, seq = ?
     WHERE id = ?`,
    kind,
    setter.at,
    setter.changeId,
    seq,
    change.itemId,
  );
  return { seq, changed: [key], unchanged: [] };
}
