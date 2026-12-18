import type { BudgetKindName } from "@foyer/shared";
import type { BreakdownStep } from "./breakdown";

/** What the Budget's breakdown has opened, which the list's headings open a kind in as well. Only
 *  the breakdown follows it, so opening a step renders nothing else. */
export class BreakdownSteps {
  #step: BreakdownStep | null = null;
  readonly #listeners = new Set<() => void>();

  /** The step open now, or null for the month. */
  readonly get = (): BreakdownStep | null => this.#step;

  /** Calls `listener` whenever the step changes, until the returned function is called. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Opens `kind`, from wherever the breakdown is. */
  openKind(kind: BudgetKindName) {
    if (this.#step?.kind === kind && this.#step.headings.length === 0) return;
    this.#set({ kind, headings: [] });
  }

  /** Opens `step`, such as a heading within what's open, or the month with null. */
  open(step: BreakdownStep | null) {
    this.#set(step);
  }

  #set(step: BreakdownStep | null) {
    this.#step = step;
    for (const listener of this.#listeners) listener();
  }
}
