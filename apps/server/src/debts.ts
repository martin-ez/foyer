import { debtBalanceProblem, debtRateProblem, isId, isIsoDate } from "@foyer/shared";
import type {
  DebtDeleteStatement,
  DebtSetStatement,
} from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import type { Applied, Setter } from "./changes";
import { itemFor, sees } from "./items";
import { bury, nextSeq, type RowKey } from "./rows";

/** Why changes to a Debt's statements are refused. */
export const debtRefusals = {
  onlyDebts: "Only a Debt has a balance and a rate.",
  noSuchStatement: "There's no such statement.",
} as const;

/** Adds a statement to a Debt the member sees: its balance on a day, and its yearly rate from then
 *  if it gives one. Statements are only ever added, so none is replaced and none conflicts. Setting
 *  one on a deleted item has no effect. */
export function setDebtStatement(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: DebtSetStatement,
): Applied {
  if (!isId(change.statementId)) return { refused: "A statement's id must be a UUID version 7." };
  if (!isIsoDate(change.on)) {
    return { refused: "A statement's day must be a day, as in “2026-12-01”." };
  }
  const problem =
    debtBalanceProblem(change.balance) ??
    (change.rate === undefined ? null : debtRateProblem(change.rate));
  if (problem) return { refused: problem };
  const found = itemFor(sql, memberId, change.itemId);
  if (!("item" in found)) return found.applied;
  const { item } = found;
  if (item.kind !== "budget" || item.budget_kind !== "debt") {
    return { refused: debtRefusals.onlyDebts };
  }
  if (statementExisted(sql, change.statementId)) {
    return { refused: "A statement with this id already exists." };
  }

  const seq = nextSeq(sql);
  sql.exec(
    `INSERT INTO debt_statements (id, item_id, day, balance, rate, set_at, set_by, seq)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    change.statementId,
    change.itemId,
    change.on,
    Number(change.balance),
    change.rate ?? null,
    setter.at,
    memberId,
    seq,
  );
  return { seq, changed: [{ kind: "debt_statement", id: change.statementId }], unchanged: [] };
}

/** Deletes a statement of a budget item the member sees, whoever set it, leaving a tombstone.
 *  Deleting it again has no effect. */
export function deleteDebtStatement(
  sql: SqlStorage,
  memberId: string,
  remove: DebtDeleteStatement,
): Applied {
  const key: RowKey = { kind: "debt_statement", id: remove.statementId };
  const [statement] = sql
    .exec<{ owner_id: string | null; space_kind: string }>(
      `SELECT spaces.owner_id, spaces.kind AS space_kind FROM debt_statements
       JOIN items ON items.id = debt_statements.item_id JOIN spaces ON spaces.id = items.space_id
       WHERE debt_statements.id = ?`,
      remove.statementId,
    )
    .toArray();
  if (!statement) {
    if (!buried(sql, remove.statementId)) return { refused: debtRefusals.noSuchStatement };
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  if (!sees(memberId, statement)) return { refused: debtRefusals.noSuchStatement };

  const seq = nextSeq(sql);
  sql.exec("DELETE FROM debt_statements WHERE id = ?", remove.statementId);
  bury(sql, [{ ...key, visibleTo: statement.owner_id, seq }]);
  return { seq, changed: [key], unchanged: [] };
}

function statementExisted(sql: SqlStorage, statementId: string): boolean {
  return (
    sql.exec("SELECT 1 FROM debt_statements WHERE id = ?", statementId).toArray().length > 0 ||
    buried(sql, statementId)
  );
}

function buried(sql: SqlStorage, statementId: string): boolean {
  return (
    sql
      .exec("SELECT 1 FROM tombstones WHERE kind = 'debt_statement' AND id = ?", statementId)
      .toArray().length > 0
  );
}
