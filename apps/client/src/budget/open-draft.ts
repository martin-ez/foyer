import { useMemo, useSyncExternalStore } from "react";
import { useHousehold } from "../shell/household";
import type { BudgetState } from "../sync/household-sync";
import { type BudgetEditor, draftEditor, planEditor } from "./budget-editing";
import { type DraftedBudget, layDraft } from "./drafts";

/** Which draft of the Budget space the device has open, if any: the device's own choice, which
 *  every view of the budget follows and nobody else sees. */
class OpenDraft {
  #draftId: string | null = null;
  readonly #listeners = new Set<() => void>();

  readonly get = (): string | null => this.#draftId;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Opens the draft `draftId`, or goes back to the plan when null. */
  set(draftId: string | null): void {
    if (draftId === this.#draftId) return;
    this.#draftId = draftId;
    for (const listener of this.#listeners) listener();
  }
}

/** The draft the device has open. */
export const openDraft = new OpenDraft();

/** The id of the draft the device has open, which may since have been closed or thrown away. */
export function useOpenDraftId(): string | null {
  return useSyncExternalStore(openDraft.subscribe, openDraft.get, openDraft.get);
}

/** The draft the device has open, laid over `budget`'s plan, or null while none is, or the one
 *  opened was made the plan or thrown away. */
export function draftedOf(
  budget: BudgetState | null,
  draftId: string | null,
): DraftedBudget | null {
  const draft = draftId === null ? undefined : budget?.drafts.get(draftId);
  if (!budget || !draft || draft.closedAt) return null;
  return layDraft(budget, draft, budget.draftChanges.values());
}

/** The Budget space's items and lines as `editor` changes them: those of its draft, laid over
 *  `budget`'s plan as it is now, or the plan's. */
export function budgetNow(
  budget: BudgetState | null,
  editor: BudgetEditor,
): Pick<BudgetState, "items" | "listLines"> | null {
  const draftId = editor.drafted?.draft.id ?? null;
  return draftId === null ? budget : draftedOf(budget, draftId);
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
