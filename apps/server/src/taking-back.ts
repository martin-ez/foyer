import { create } from "@bufbuild/protobuf";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  type ChangeValue,
  change,
  changesBackTo,
  dayIn,
  layDraft,
  mixPaint,
  newId,
  positionsInOrder,
  spacesInOrder,
  type Things,
  takesBack,
  takesBackInDraft,
  undoneDraftName,
  wholePaint,
} from "@foyer/shared";
import {
  type BudgetDraft,
  type BudgetDraftChange,
  type BudgetPlan,
  BudgetPlanSchema,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { refuse } from "./act";
import type { MemberView } from "./member-view";
import { isAsLeft, isSame, kept, type Touched, thingsIn, touched } from "./touched";

/** What an action did: its changes, in order, and what they touched, as it was before them and as
 *  they left it. */
export type DoneOnce = { changes: readonly ChangeValue[]; was: Touched; left: Touched };

/** The changes that take back an action and nothing done since, or null when something it changed
 *  has changed again. Refuses, saying why, what can't be taken back at all. */
export function changesBack(view: MemberView, done: DoneOnce): ChangeValue[] | null {
  const { changes, was, left } = done;
  if (changes.some((each) => each.case === "spaceCreate")) {
    refuse("A space is never deleted, so it stays. Archive it to put it away.");
  }
  const now = touched(view, changes);
  const undoing = takesBack(thingsIn(was), thingsIn(left), changes, view.clock.today);
  if (!isAsLeft(was, left, now, view) || !undoing.isAsLeft(withDebts(view, was, now))) return null;
  const drafts = [...kept(was, "budgetDraft"), ...kept(left, "budgetDraft")].map(({ id }) => id);
  const parts = [
    orderBack(view, was, left, now),
    paintBack(was, left, now),
    ...[...new Set(drafts)].map((id) => draftBack(view, id, done, now)),
  ];
  const others = parts.flatMap((part) => part ?? []);
  return parts.includes(null) ? null : [...undoing.changes, ...others];
}

function withDebts(view: MemberView, was: Touched, now: Touched): Things {
  const things = thingsIn(now);
  const debts = kept(was, "debtStatement").flatMap(({ itemId }) => view.item(itemId) ?? []);
  return { ...things, item: new Map([...things.item, ...debts.map((it) => [it.id, it] as const)]) };
}

function orderBack(
  view: MemberView,
  was: Touched,
  left: Touched,
  now: Touched,
): ChangeValue[] | null {
  const moved = kept(left, "spacePosition");
  if (moved.length === 0) return [];
  const isMovedSince = [...left].some(
    ([key, row]) => row.case === "spacePosition" && !isSame(row, now.get(key)),
  );
  if (isMovedSince) return null;
  const ids = new Set(moved.map(({ spaceId }) => spaceId));
  const positions = view.read("spacePosition");
  const placed = new Map(positions.map(({ spaceId, position }) => [spaceId, position]));
  const before = [
    ...positions.filter(({ spaceId }) => !ids.has(spaceId)),
    ...kept(was, "spacePosition"),
  ];
  const ordered = spacesInOrder(view.everySpace, before).map(({ id }) => ({
    id,
    position: placed.get(id) ?? "",
  }));
  return [...positionsInOrder(ordered, "")].map(([spaceId, position]) =>
    change({ case: "spaceSetPosition", value: { spaceId, position } }),
  );
}

function paintBack(was: Touched, left: Touched, now: Touched): ChangeValue[] | null {
  const [before] = kept(was, "household");
  if (!before?.paint) return [];
  const isMixedSince = [...left].some(
    ([key, row]) => row.case === "household" && !isSame(row, now.get(key)),
  );
  return isMixedSince ? null : [mixPaint(wholePaint(before.paint))];
}

function draftBack(
  view: MemberView,
  draftId: string,
  { changes, was, left }: DoneOnce,
  now: Touched,
): ChangeValue[] | null {
  const draftIn = (rows: Touched) => kept(rows, "budgetDraft").find(({ id }) => id === draftId);
  const heldIn = (rows: Touched) =>
    kept(rows, "budgetDraftChange").filter((each) => each.draftId === draftId);
  const [before, after, is] = [was, left, now].map(draftIn);
  if (!after) return before ? draftAgain(before, heldIn(was)) : [];
  if (!is) refuse("That draft is gone, so there is nothing to take back.");
  if (after.closedAt && !before?.closedAt) return planBack(view, after, heldIn(left));
  if (is.closedAt) refuse("That draft is the plan now, so it stays.");
  if (!before) {
    const isAsMade =
      heldIn(now).length === heldIn(left).length &&
      [...left].every(([key, row]) => isSame(row, now.get(key)));
    return isAsMade ? [change({ case: "draftDiscard", value: { draftId } })] : null;
  }
  const isRenamed = before.name !== after.name;
  if (isRenamed && is.name !== after.name) return null;
  const items = new Map(view.budgetHeld.items.map((item) => [item.id, item]));
  const back = takesBackInDraft(
    draftId,
    changes.flatMap((each) => targetOf(each, draftId)),
    heldIn(was),
    heldIn(left),
  )(heldIn(now), items);
  if (!back) return null;
  const { name } = before;
  return [
    ...(isRenamed ? [change({ case: "draftRename", value: { draftId, name } })] : []),
    ...back,
  ];
}

function targetOf(each: ChangeValue, draftId: string): string[] {
  switch (each.case) {
    case "draftChange":
    case "draftUndoChange":
      return each.value.draftId === draftId ? [each.value.targetId] : [];
    case "draftUndoStatement":
      return each.value.draftId === draftId ? [each.value.itemId] : [];
    default:
      return [];
  }
}

function targetsIn(held: readonly BudgetDraftChange[]): string[] {
  return held.map(({ targetId }) => targetId);
}

function draftAgain({ name }: BudgetDraft, held: readonly BudgetDraftChange[]): ChangeValue[] {
  const draftId = newId();
  const isItem = ({ target }: BudgetDraftChange) => target.case === "item";
  const itemsFirst = [...held.filter(isItem), ...held.filter((each) => !isItem(each))];
  return [
    change({ case: "draftCreate", value: { draftId, name } }),
    ...itemsFirst.map(({ targetId, change: does, target }) =>
      change({ case: "draftChange", value: { draftId, targetId, change: does, target } }),
    ),
  ];
}

function planBack(
  view: MemberView,
  { id: madeFrom, closedAt }: BudgetDraft,
  held: readonly BudgetDraftChange[],
): ChangeValue[] | null {
  const { today, timeZone } = view.clock;
  const [version] = view.read("budgetVersion", "budget_versions.draft_id = ?2", madeFrom);
  if (!version?.plan || !closedAt) return null;
  const madeOn = dayIn(timestampMs(closedAt), timeZone);
  const plan = create(BudgetPlanSchema, view.budgetHeld);
  const then = planWith(view.budget.id, version.plan, madeFrom, held, madeOn);
  if (changesBackTo(plan, then, today, newId).length > 0) return null;
  const draftId = newId();
  const value = { draftId, versionId: version.id, name: undoneDraftName(version.draftName), today };
  return [
    ...statementsMadeWith(view, held, timestampMs(closedAt)),
    change({ case: "draftFromVersion", value }),
    change({ case: "draftApply", value: { draftId, today } }),
  ];
}

function planWith(
  budgetId: string,
  plan: BudgetPlan,
  draftId: string,
  held: readonly BudgetDraftChange[],
  today: string,
): BudgetPlan {
  const { items, lines, marks } = layDraft(budgetId, plan, draftId, held, today);
  const stays = ({ id }: { id: string }) => marks.get(id) !== "removed";
  const left = items.filter(stays);
  const holders = new Set([budgetId, ...left.map(({ id }) => id)]);
  const { statements } = plan;
  return create(BudgetPlanSchema, {
    items: left,
    lines: lines.filter((line) => stays(line) && holders.has(line.parentId)),
    statements,
  });
}

function statementsMadeWith(
  view: MemberView,
  held: readonly BudgetDraftChange[],
  at: number,
): ChangeValue[] {
  const debts = held.filter(({ target }) => target.case === "item" && target.value.statement);
  const ids = new Set(targetsIn(debts));
  return view
    .read("debtStatement")
    .filter(({ itemId, setAt }) => ids.has(itemId) && setAt && timestampMs(setAt) === at)
    .map(({ id: statementId }) => change({ case: "debtDeleteStatement", value: { statementId } }));
}
