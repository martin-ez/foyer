import { equals, isMessage } from "@bufbuild/protobuf";
import { type ChangeValue, change } from "./actions";
import { budgetItemProblem, budgetItemValue } from "./budget-item";
import { draftedValue, undoInDraft, valuesSetIn } from "./drafting";
import { BudgetKind } from "./gen/foyer/documents/v1/budget_pb";
import {
  type BudgetDraftChange,
  BudgetDraftChangeKind,
  BudgetDraftStatementSchema,
  type DraftChange,
} from "./gen/foyer/documents/v1/draft_pb";
import type { Item } from "./gen/foyer/documents/v1/item_pb";

const { ADD, EDIT } = BudgetDraftChangeKind;

/** How to take back what a person did in a draft to the items and lines `ids`, from what drafts held
 *  before and after it. Given what drafts hold now and the plan's items, it gives the changes that
 *  keep what anyone did since, or null when what the person did can't be taken back on its own. */
export function takesBackInDraft(
  draftId: string,
  ids: readonly string[],
  before: Iterable<BudgetDraftChange>,
  after: Iterable<BudgetDraftChange>,
): (now: Iterable<BudgetDraftChange>, plan: ReadonlyMap<string, Item>) => ChangeValue[] | null {
  const [was, is] = [heldIn(draftId, before), heldIn(draftId, after)];
  const changed = [...new Set([...ids, ...ids.flatMap((id) => addedUnder(id, was))])];
  const isLine = (id: string) => (was.get(id) ?? is.get(id))?.of === "line";
  const itemsFirst = [...changed.filter((id) => !isLine(id)), ...changed.filter(isLine)];
  return (now, plan) => {
    const has = heldIn(draftId, now);
    const back: ChangeValue[] = [];
    for (const id of itemsFirst) {
      const held = has.get(id);
      const left = heldOnceTakenBack(was.get(id), is.get(id), held);
      if (left === held) continue;
      if (left === null || !canHold(left, plan.get(id))) return null;
      if (!held || keepsAll(held, left)) {
        if (left) back.push(holds(draftId, id, left, held));
        continue;
      }
      back.push(...undoInDraft(draftId, id));
      if (left) back.push(holds(draftId, id, left));
      if (!left && !plan.has(id)) continue;
      for (const lineId of addedUnder(id, has)) {
        const line = has.get(lineId);
        if (line) back.push(holds(draftId, lineId, line));
      }
    }
    return back;
  };
}

type Values = Record<string, unknown>;

type Held = { does: BudgetDraftChangeKind; of: "item" | "line"; place: Values; values: Values };

type HeldById = ReadonlyMap<string, Held>;

function heldIn(draftId: string, changes: Iterable<BudgetDraftChange>): HeldById {
  const held = new Map<string, Held>();
  for (const { draftId: ofDraft, targetId, change: does, target } of changes) {
    if (ofDraft !== draftId || target.case === undefined) continue;
    const { parentId, budgetKind } = target.case === "line" ? target.value : {};
    const place = target.case === "line" && does === ADD ? { parentId, budgetKind } : {};
    held.set(targetId, { does, of: target.case, place, values: valuesSetIn(target) });
  }
  return held;
}

function addedUnder(itemId: string, held: HeldById): string[] {
  return [...held].filter(([, { place }]) => place.parentId === itemId).map(([id]) => id);
}

function keepsAll(held: Held, left: Held | undefined): boolean {
  if (left?.does !== held.does) return false;
  return Object.keys(held.values).every((name) => name in left.values);
}

function holds(draftId: string, targetId: string, left: Held, held?: Held): ChangeValue {
  const { does, of, place, values } = left;
  const set = Object.entries(values).filter(([name, value]) => !isSame(value, held?.values[name]));
  const target = { case: of, value: { ...place, ...Object.fromEntries(set) } };
  const value = { draftId, targetId, change: does, target: target as DraftChange["target"] };
  return change({ case: "draftChange", value });
}

function heldOnceTakenBack(
  was: Held | undefined,
  is: Held | undefined,
  now: Held | undefined,
): Held | undefined | null {
  const [before, after, values] = [was?.values ?? {}, is?.values ?? {}, { ...now?.values }];
  const isAsLeft = (name: string) => isSame(values[name], after[name]);
  const isStill = doesOf(now) === doesOf(is);
  if (doesOf(was) !== doesOf(is)) {
    const isRenamed = is?.does === ADD && !(isAsLeft("title") && isAsLeft("text"));
    return isStill && !isRenamed ? was : null;
  }
  const changed = Object.keys({ ...before, ...after }).filter(
    (name) => !isSame(before[name], after[name]),
  );
  if (changed.length === 0) return now;
  const onItsDates = changed.some((name) => name === "due" || name === "repeat");
  const asLeft = onItsDates ? [...changed, "due", "repeat"] : changed;
  if (!isStill || !asLeft.every(isAsLeft)) return null;
  for (const name of changed) {
    if (name in before) values[name] = before[name];
    else delete values[name];
  }
  const known = now ?? was;
  const isNothing = known?.does !== ADD && Object.keys(values).length === 0;
  return known && !isNothing ? { ...known, values } : undefined;
}

function doesOf(held: Held | undefined): BudgetDraftChangeKind {
  return held?.does ?? EDIT;
}

function canHold(left: Held | undefined, planned: Item | undefined): boolean {
  if (left?.of !== "item") return true;
  if (left.does !== ADD && !planned) return false;
  const value = draftedValue(planned ? budgetItemValue(planned) : null, left.values);
  const { statement } = left.values;
  return !budgetItemProblem(value) && (!statement || value.kind === BudgetKind.DEBT);
}

function isSame(one: unknown, other: unknown): boolean {
  if (one === other) return true;
  const areStatements =
    isMessage(one, BudgetDraftStatementSchema) && isMessage(other, BudgetDraftStatementSchema);
  return areStatements && equals(BudgetDraftStatementSchema, one, other);
}
