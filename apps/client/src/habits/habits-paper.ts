import { addHabit, isGoingOn, moveRows, stepRows } from "@foyer/shared";
import type { HouseholdView } from "../household/view";
import { type LandingRow, type ListRules, type MovedRows, Paper } from "../writing/paper";

/** What the page of someone's Habits goes by. */
export const habitsPageId = "habits";

/** The page of someone's Habits while it's open. It lists the habits they have, and only a new one is
 *  typed in there, at the end. */
export class HabitsPaper extends Paper {
  override readonly rules: ListRules = {
    changesOffline: true,
    typesOnlyNew: true,
    atEnd: (view) => addHabit(this.#document(view)),
    after: (view) => addHabit(this.#document(view)),
    asHeading: () => null,
    movesAlong: (view, id) => (this.rowsIn(view).some((row) => row.id === id) ? [id] : []),
    land: (view, ids, after) => moved(ids, moveRows(this.#document(view), ids, after)),
    step: (view, ids, way) =>
      moved(ids, stepRows(this.#document(view), ids, way, this.rowsIn(view))),
    places: [],
    send: () => null,
  };

  constructor(habitsId: string) {
    super(habitsId, habitsPageId);
  }

  override rowsIn(view: HouseholdView, parentId = this.id) {
    const rows = super.rowsIn(view, parentId);
    return parentId === this.id
      ? rows.filter((row) => row.is === "item" && isGoingOn(row.item))
      : rows;
  }

  override landingRows(view: HouseholdView): LandingRow[] {
    return this.rowsIn(view).map(({ id }) => ({ id, parentId: this.id, isItem: false }));
  }

  #document(view: HouseholdView) {
    return { id: this.id, rows: view.rowsIn(this.id) };
  }
}

function moved(ids: readonly string[], changes: MovedRows["changes"]): MovedRows {
  return { ids: [...ids], changes, into: null };
}
