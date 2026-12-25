import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  change,
  draftNameLimit,
  draftNameProblem,
  newId,
  openDrafts,
  undoInDraft,
  undoneDraftName,
} from "@foyer/shared";
import type { BudgetVersion } from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { afterMoves } from "../design/stillness";
import { messages, named } from "../frame/messages";
import type { Places } from "../frame/places";
import { ask } from "../frame/questions";
import { Store } from "../frame/store";
import { clock, dayAt } from "../household/clock";
import { rowsWithDraft } from "../household/drafted";
import type { Household } from "../household/household";
import type { HouseholdView } from "../household/view";
import { changesWords, statementDay, throwingAwayWords } from "./budget-words";

/** The draft someone has just started, whose name is ready for them to change, or null. */
export const justStarted = new Store<string | null>(null);

/** A draft or an earlier plan in the list of them: what it's called, and what's said under that,
 *  in pieces. */
export type Listed = { id: string; name: string; says: string[] };

/** The drafts to go on with, but for the one that's open, and every earlier plan, the last first. */
export function draftsListed(
  household: Household,
  view: HouseholdView,
  today: string,
): { drafts: Listed[]; earlier: Listed[] } {
  const { rows } = view.asPlanned;
  return {
    drafts: openDrafts(rows.budgetDraft.values())
      .filter(({ id }) => id !== view.draft?.id)
      .map(({ id, name, madeBy }) => {
        const size = rowsWithDraft(rows, id, today) ?? { changes: 0, dropped: 0 };
        return { id, name, says: [`By ${household.nameOf(madeBy)}`, ...changesWords(size)] };
      }),
    earlier: [...rows.budgetVersion.values()]
      .sort((one, other) => madeAt(other) - madeAt(one))
      .map((version) => {
        const { id, draftName } = version;
        return {
          id,
          name: `Before “${draftName}”`,
          says: [`The plan until ${untilOf(version, today)}`],
        };
      }),
  };
}

/** Starts a draft with nothing in it, over the plan. */
export function tryChanges(household: Household) {
  const draftId = newId();
  leave(household);
  if (!household.make(change({ case: "draftCreate", value: { draftId, name: "New draft" } })))
    return;
  justStarted.set(draftId);
  household.openDraft(draftId);
}

/** Goes on with a draft the household kept. */
export function goOnWith(household: Household, draftId: string) {
  leave(household);
  household.openDraft(draftId);
}

/** Starts a draft that puts an earlier plan back. */
export function goBackTo(household: Household, versionId: string) {
  const { today } = clock.get();
  const version = household.view.get().rows.budgetVersion.get(versionId);
  if (!version) return;
  leave(household);
  const draftId = newId();
  const until = untilOf(version, today);
  const name = `Back to ${until === "today" ? "earlier today" : until}`;
  const back = change({ case: "draftFromVersion", value: { draftId, versionId, name, today } });
  if (household.make(back)) household.openDraft(draftId);
}

/** Gives the open draft another name. A blank one is no name, so it keeps the one it has. */
export function rename(household: Household, typed: string) {
  const { draft, rows } = household.view.get();
  const name = [...typed.trim()].slice(0, draftNameLimit).join("").trim();
  if (!draft || draftNameProblem(name) || rows.budgetDraft.get(draft.id)?.name === name) return;
  household.make(change({ case: "draftRename", value: { draftId: draft.id, name } }));
}

/** Goes back to the plan and says where the draft is. One that changes nothing is thrown away, if
 *  it's this member's. */
export function closeDraft(household: Household) {
  const name = openName(household);
  if (leave(household) && name !== null) messages.say(`${named(name)} is kept in Drafts`);
}

/** Goes back to the plan once someone leaves the Budget, until the function it gives is called. */
export function followDraft(household: Household, places: Places): () => void {
  let drop = () => {};
  const stop = places.place.follow(() => {
    drop();
    if (household.draft.get() === null || isInBudget(places)) return;
    drop = afterMoves(() => {
      if (!isInBudget(places)) closeDraft(household);
    });
  });
  return () => {
    stop();
    drop();
  };
}

function isInBudget(places: Places): boolean {
  return places.place.get().trail[0].id === "budget";
}

/** Throws the open draft away, asking first when it changes something, as it can't be brought
 *  back. */
export function throwAway(household: Household) {
  const { draft } = household.view.get();
  const name = openName(household);
  if (!draft || name === null) return;
  if (draft.changes === 0) return discard(household, draft.id);
  const { title, words, stay, go } = throwingAwayWords(name, draft.changes);
  ask({ title, words, stay, go: { title: go, onPress: () => discard(household, draft.id) } });
}

function discard(household: Household, draftId: string) {
  if (household.view.get().draft?.id !== draftId) return;
  const discards = change({ case: "draftDiscard", value: { draftId } });
  if (household.make(discards)) messages.say("The draft is gone. The plan is as it was");
}

/** Makes the open draft the plan, and offers the plan before back. */
export function makeThePlan(household: Household) {
  const { draft } = household.view.get();
  const name = openName(household);
  if (!draft || name === null || draft.changes === 0) return;
  const { id: draftId } = draft;
  const { today } = clock.get();
  if (!household.make(change({ case: "draftApply", value: { draftId, today } }))) return;
  messages.say(`${named(name)} is the plan now`, () => putPlanBack(household, draftId, name));
}

/** Leaves an item or a line as the plan has it, in the open draft. */
export function putBackInDraft(household: Household, id: string) {
  const { draft } = household.view.get();
  if (draft) household.make(...undoInDraft(draft.id, id));
}

function putPlanBack(household: Household, appliedId: string, name: string) {
  const versions = [...household.view.get().rows.budgetVersion.values()];
  const version = versions.find(({ draftId }) => draftId === appliedId);
  if (!version) return messages.say("The plan before is in Drafts, once this is saved");
  const { today } = clock.get();
  const draftId = newId();
  const value = { draftId, versionId: version.id, name: undoneDraftName(name), today };
  const made = household.make(
    change({ case: "draftFromVersion", value }),
    change({ case: "draftApply", value: { draftId, today } }),
  );
  if (made) messages.speak("The plan is as it was");
}

function leave(household: Household): boolean {
  const { draft, rows } = household.view.get();
  if (!draft) return false;
  const isMine = rows.budgetDraft.get(draft.id)?.madeBy === household.memberId;
  const isEmpty = draft.changes + draft.dropped === 0;
  household.openDraft(null);
  if (!isMine || !isEmpty || !household.connection.online.get()) return true;
  return !household.make(change({ case: "draftDiscard", value: { draftId: draft.id } }));
}

function openName(household: Household): string | null {
  const { draft, rows } = household.view.get();
  return (draft && rows.budgetDraft.get(draft.id)?.name) ?? null;
}

function untilOf(version: BudgetVersion, today: string): string {
  const day = dayAt(madeAt(version));
  return day === today ? "today" : statementDay(day, today);
}

function madeAt({ madeAt: at }: BudgetVersion): number {
  return at ? timestampMs(at) : 0;
}
