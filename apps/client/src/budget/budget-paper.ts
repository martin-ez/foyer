import {
  atStart,
  type DocumentRow,
  itemToHeading,
  movesAlong,
  newBudgetItem,
  placeInBudget,
  stepOf,
  type Written,
} from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { clock } from "../household/clock";
import type { HouseholdView } from "../household/view";
import { type LandingRow, type ListRules, Paper, type ShownRow } from "../writing/paper";
import { budgetOf, listedOn, rowsOfKind } from "./budget-now";
import { budgetPageId, everyKind, factsOfKind, kindAt } from "./kinds";
import { movedToKind } from "./moving";

const lastAdded = { kind: BudgetKind.EXPENSE };

/** One of the Budget's pages while it's open: the first one, a kind's, or a heading's. */
export class BudgetPaper extends Paper {
  override readonly rules: ListRules = {
    changesOffline: false,
    typesOnlyNew: false,
    atEnd: (view) => {
      const listed = this.#listed(view);
      const kinds = listed.filter(({ kind }) => listed.length === 1 || kind === lastAdded.kind);
      const [{ kind, rows } = { kind: lastAdded.kind, rows: [] }] = kinds;
      const last = rows.findLast(({ id }) => !isTakenOut(view, id));
      return this.#started(view, kind, last?.id ?? this.#heading);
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
    movesAlong: (view, id) => movesAlong(this.#listWith(view, id)?.rows ?? [], id),
    land: (view, ids, after) => {
      const isFirst = after === null || kindAt(after) !== null;
      const kind = isFirst ? this.#kindFrom(view, after) : this.#kindOf(view, after);
      return kind === null
        ? null
        : movedToKind(view, ids, kind, isFirst ? (this.#heading ?? atStart) : after);
    },
    step: (view, ids, way) => {
      const { kind, rows } = this.#listWith(view, ids[0]) ?? { kind: null, rows: [] };
      const along = ids.flatMap((id) => movesAlong(rows, id));
      const step = stepOf(rows, along, way);
      return kind === null || !step
        ? null
        : movedToKind(view, step.ids, kind, step.after ?? this.#heading ?? atStart);
    },
    places: everyKind,
    send: (view, ids, placeId) => {
      const kind = kindAt(placeId)?.kind ?? null;
      const others = ids.filter((id) => this.#kindOf(view, id) !== kind);
      return kind === null ? null : movedToKind(view, others, kind, null);
    },
  };

  override rows(view: HouseholdView): ShownRow[] {
    const shown = (row: DocumentRow) => ({ row, parentId: this.id, inside: [] });
    return this.#listed(view).flatMap(({ rows }) => rows.map(shown));
  }

  override landingRows(view: HouseholdView): LandingRow[] {
    const isFirstPage = this.pageId === budgetPageId;
    const place = { parentId: this.id, isItem: false };
    return this.#movable(view).flatMap(({ kind, rows }) => [
      ...(isFirstPage ? [{ ...place, id: factsOfKind(kind).id, stays: true }] : []),
      ...rows.map(({ id }) => ({ ...place, id })),
    ]);
  }

  get #heading(): string | null {
    return this.pageId === budgetPageId || kindAt(this.pageId) ? null : this.pageId;
  }

  #movable(view: HouseholdView) {
    return this.#listed(view).map(({ kind, rows }) => ({
      kind,
      rows: rows.filter(({ id }) => !isTakenOut(view, id)),
    }));
  }

  #listWith(view: HouseholdView, id = "") {
    return this.#movable(view).find(({ rows }) => rows.some((row) => row.id === id));
  }

  #kindFrom(view: HouseholdView, kindId: string | null): BudgetKind | null {
    if (kindId !== null) return kindAt(kindId)?.kind ?? null;
    const [only, ...others] = this.#listed(view);
    return only && others.length === 0 ? only.kind : null;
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

function isTakenOut({ draft }: HouseholdView, id: string): boolean {
  return draft?.marks.get(id) === "removed";
}
