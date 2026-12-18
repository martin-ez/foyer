import { useMemo, useSyncExternalStore } from "react";
import { useHousehold } from "../shell/household";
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
