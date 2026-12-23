import {
  type ChangeValue,
  change,
  idsChangedBy,
  inDraft,
  type LaidDraft,
  layDraft,
  undoInDraft,
} from "@foyer/shared/documents";
import { budgetSpaceOf, planOf, type Rows } from "../sync/rows";
import type { HouseholdView } from "./view";

/** The draft of the Budget someone is trying out: the household without it, what it does to each
 *  item and line it touches, how many changes that is, and how many have nothing left to change. */
export type OpenDraft = DraftFacts & { id: string; plan: HouseholdView };

type DraftFacts = Pick<LaidDraft, "marks" | "changes" | "dropped">;

/** The rows with an open draft laid over the plan, and what it does to it, or null once there's no
 *  such draft to change. */
export function rowsWithDraft(
  rows: Rows,
  draftId: string,
  today: string,
): (DraftFacts & { rows: Rows }) | null {
  const draft = rows.budgetDraft.get(draftId);
  const budget = budgetSpaceOf(rows);
  if (!draft || draft.closedAt || !budget) return null;
  const plan = planOf(rows, budget.id);
  const laid = layDraft(budget.id, plan, draftId, rows.budgetDraftChange.values(), today);
  const withLaid = <Row extends { id: string }>(all: ReadonlyMap<string, Row>, over: Row[]) =>
    over.every((row) => all.get(row.id) === row)
      ? all
      : new Map([...all, ...over.map((row) => [row.id, row] as const)]);
  return {
    rows: {
      ...rows,
      item: withLaid(rows.item, laid.items),
      line: withLaid(rows.line, laid.lines),
      debtStatement: withLaid(rows.debtStatement, laid.statements),
    },
    marks: laid.marks,
    changes: laid.changes,
    dropped: laid.dropped,
  };
}

/** Whether a change is to the Budget's plan, or puts something in it. Deleting a statement always is,
 *  since only the Budget's Debts have them. */
export function changesPlan(view: HouseholdView, value: ChangeValue): boolean {
  const budget = view.budget?.id;
  if (budget === undefined) return false;
  if (value.case === "debtDeleteStatement") return true;
  const isIn = (id: string) =>
    (view.item(id) ?? view.rows.line.get(id))?.spaceId === budget ||
    view.draft?.marks.has(id) === true;
  if (value.case === "itemCreate" || value.case === "lineCreate") return isIn(value.value.parentId);
  return idsChangedBy(value).some(isIn);
}

/** Those of `changes` that an open draft takes in, which are to the plan. A tick isn't one, since a
 *  bill is paid whatever the household tries out, and neither is a change to a draft. */
export function changesDrafted(view: HouseholdView, changes: readonly ChangeValue[]) {
  const staysAsItIs = ({ case: does }: ChangeValue) =>
    does === "itemTick" || does === "itemUntick" || does?.startsWith("draft");
  return changes.filter((each) => !staysAsItIs(each) && changesPlan(view, each));
}

/** The ids of the items and lines that `changes` are to, before they're made. Deleting a statement is
 *  a change to its Debt. */
export function idsDrafted(view: HouseholdView, changes: readonly ChangeValue[]): string[] {
  const ids = changes.flatMap((each) => {
    if (each.case !== "debtDeleteStatement") return idsChangedBy(each);
    return view.rows.debtStatement.get(each.value.statementId)?.itemId ?? [];
  });
  return [...new Set(ids)];
}

/** The changes to make while a draft is open: those to the plan do it in the draft instead. */
export function changesInDraft(
  view: HouseholdView,
  draftId: string,
  changes: readonly ChangeValue[],
): ChangeValue[] {
  const budget = view.budget;
  if (!budget) return [...changes];
  const drafted = changesDrafted(view, changes);
  const others = changes.filter((each) => !drafted.includes(each));
  const isItem = (id: string) => view.item(id) !== undefined;
  return [...others, ...inDraft(budget.id, draftId, drafted, isItem)];
}

/** The changes that put back what a draft does now to some items and lines, whatever is done to them
 *  in the meantime. */
export function draftAsNow(
  { rows }: HouseholdView,
  draftId: string,
  ids: readonly string[],
): ChangeValue[] {
  const own = [...rows.budgetDraftChange.values()].filter((each) => each.draftId === draftId);
  const isUnder = (parentId: string) => parentId !== "" && ids.includes(parentId);
  const kept = own.filter(
    ({ targetId, target }) =>
      ids.includes(targetId) || (target.case === "line" && isUnder(target.value.parentId)),
  );
  const itemsFirst = kept.sort(
    (one, other) => Number(one.target.case === "line") - Number(other.target.case === "line"),
  );
  return [
    ...ids.flatMap((id) => undoInDraft(draftId, id)),
    ...itemsFirst.map(({ targetId, change: does, target }) =>
      change({ case: "draftChange", value: { draftId, targetId, change: does, target } }),
    ),
  ];
}
