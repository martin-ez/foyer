import {
  type DocumentRow,
  itemToHeading,
  newBudgetItem,
  placeInBudget,
  type Written,
} from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { clock } from "../household/clock";
import type { HouseholdView } from "../household/view";
import { type ListRules, Paper, type ShownRow } from "../writing/paper";
import { budgetOf, listedOn, rowsOfKind } from "./budget-now";
import { budgetPageId, kindAt } from "./kinds";

const lastAdded = { kind: BudgetKind.EXPENSE };

/** One of the Budget's pages while it's open: the first one, a kind's, or a heading's. */
export class BudgetPaper extends Paper {
  override readonly rules: ListRules = {
    atEnd: (view) => {
      const listed = this.#listed(view);
      const kinds = listed.filter(({ kind }) => listed.length === 1 || kind === lastAdded.kind);
      const [{ kind, rows } = { kind: lastAdded.kind, rows: [] }] = kinds;
      const last = rows.findLast(({ id }) => view.draft?.marks.get(id) !== "removed");
      const heading = this.pageId === budgetPageId || kindAt(this.pageId) ? null : this.pageId;
      return this.#started(view, kind, last?.id ?? heading);
    },
    after: (view, id) => {
      const kind = this.#kindOf(view, id);
      return kind === null ? null : this.#started(view, kind, id);
    },
    asHeading: (view, id) => {
      const item = view.item(id);
      const now = budgetOf(view, clock.get().today);
      if (item?.budget?.amount !== 0n || !now) return null;
      return itemToHeading(item, rowsOfKind(now, item.budget.kind));
    },
  };

  override rows(view: HouseholdView): ShownRow[] {
    const shown = (row: DocumentRow) => ({ row, parentId: this.id, inside: [] });
    return this.#listed(view).flatMap(({ rows }) => rows.map(shown));
  }

  #listed(view: HouseholdView) {
    const now = budgetOf(view, clock.get().today);
    return now ? listedOn(now, this.pageId) : [];
  }

  #kindOf(view: HouseholdView, id: string): BudgetKind | null {
    const now = budgetOf(view, clock.get().today);
    return now && (placeInBudget(now.reading, id)?.section.kind ?? null);
  }

  #started(view: HouseholdView, kind: BudgetKind, after: string | null): Written | null {
    const { today } = clock.get();
    const now = budgetOf(view, today);
    if (!now) return null;
    lastAdded.kind = kind;
    return newBudgetItem(rowsOfKind(now, kind), after, today);
  }
}
