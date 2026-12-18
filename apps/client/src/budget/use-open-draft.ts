import { useMemo, useSyncExternalStore } from "react";
import { useHousehold } from "../shell/household";
import { useLayerPlace } from "../shell/layers";
import { placeHref } from "../shell/places";
import { type BudgetEditor, draftEditor, planEditor } from "./budget-editing";
import type { DraftedBudget } from "./drafts";
import { draftedOf, openDraft } from "./open-draft";

/** The id of the draft the device has open, which may since have been closed or thrown away. */
export function useOpenDraftId(): string | null {
  return useSyncExternalStore(openDraft.subscribe, openDraft.get, openDraft.get);
}

/** The draft the device has open laid over the plan, or null while none is. */
export function useDrafted(): DraftedBudget | null {
  const { state } = useHousehold();
  const draftId = useOpenDraftId();
  const { budget } = state;
  return useMemo(() => draftedOf(budget, draftId), [budget, draftId]);
}

/** The draft the device has open laid over the plan, for a layer in front of the Budget's view, or
 *  null in front of any other view, such as the Calendar's, which shows the plan. */
export function useLayerDrafted(): DraftedBudget | null {
  const { state } = useHousehold();
  const draftId = useOpenDraftId();
  const inBudget = useLayerPlace() === placeHref({ kind: "budget" });
  const { budget } = state;
  return useMemo(() => (inBudget ? draftedOf(budget, draftId) : null), [inBudget, budget, draftId]);
}

/** What changes the Budget space as the device has it open: `drafted`, the draft it has open, or
 *  the plan when that's null. */
export function useBudgetEditor(drafted: DraftedBudget | null): BudgetEditor | null {
  const { state, sync } = useHousehold();
  const spaceId = state.budget?.space.id ?? null;
  return useMemo(() => {
    if (drafted) return draftEditor(sync, drafted);
    return spaceId === null ? null : planEditor(sync, spaceId);
  }, [sync, drafted, spaceId]);
}
