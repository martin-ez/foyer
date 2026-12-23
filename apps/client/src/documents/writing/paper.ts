import type { DocumentRow, Written } from "@foyer/shared/documents";
import { Store } from "../frame/store";
import type { HouseholdView } from "../household/view";

/** A row as a page shows it, with what's inside it when it's unfolded. */
export type ShownRow = { row: DocumentRow; parentId: string; inside: readonly ShownRow[] };

/** What writing does on a page whose rows aren't like those of other documents, such as one of the
 *  Budget's. */
export type ListRules = {
  /** Starts a row at the end of the page. */
  atEnd: (view: HouseholdView) => Written | null;
  /** Starts a row right after another. */
  after: (view: HouseholdView, id: string) => Written | null;
  /** Makes what starts with "# " a heading, when it can be one. */
  asHeading: (view: HouseholdView, id: string) => Written | null;
};

/** One page while it's open: which of its items are unfolded, and what was typed on it. */
export class Paper {
  /** The item the page is of, or the place, when it lists what's on a day. */
  readonly id: string;
  /** What the page goes by where someone is: the item's id, or "inbox". */
  readonly pageId: string;
  /** The day whose things the page lists, or null on an item's own page. */
  readonly day: string | null;
  /** When it opened, in milliseconds since 1970. */
  readonly since = Date.now();
  /** The items whose rows show under them. */
  readonly unfolded = new Store<ReadonlySet<string>>(new Set());
  /** The rows typed or moved here since the page opened, by their ids. */
  readonly typed = new Set<string>();
  /** The page's own rules for its rows, or null for those of any document. */
  readonly rules: ListRules | null = null;
  /** Whether only words go here, and no items. */
  readonly onlyWords: boolean;

  constructor(
    id: string,
    pageId: string,
    { day = null, onlyWords = false }: { day?: string | null; onlyWords?: boolean } = {},
  ) {
    this.id = id;
    this.pageId = pageId;
    this.day = day;
    this.onlyWords = onlyWords;
  }

  /** Shows what's inside an item under it. */
  unfold(itemId: string) {
    this.unfolded.set(new Set([...this.unfolded.get(), itemId]));
  }

  /** Shows what's inside an item, or hides it again. */
  turn(itemId: string) {
    const before = this.unfolded.get();
    if (!before.has(itemId)) return this.unfold(itemId);
    this.unfolded.set(new Set([...before].filter((id) => id !== itemId)));
  }

  /** Notes that someone typed in a row here, which keeps it in sight inside an unfolded item. */
  noteTyped(id: string) {
    this.typed.add(id);
  }

  /** The rows as the page shows them. Under an unfolded item are the items in it, and the lines
   *  someone typed there since the page opened. */
  rows(view: HouseholdView): ShownRow[] {
    const unfolded = this.unfolded.get();
    return view.rowsIn(this.id).map((row) => ({
      row,
      parentId: this.id,
      inside:
        row.is === "item" && unfolded.has(row.id)
          ? view
              .rowsIn(row.id)
              .filter((each) => each.is === "item" || this.typed.has(each.id))
              .map((each) => ({ row: each, parentId: row.id, inside: [] }))
          : [],
    }));
  }

  /** These rows in the order the page shows them, without those it doesn't. */
  inOrder(view: HouseholdView, ids: readonly string[]): string[] {
    const shown = this.rows(view).flatMap(({ row, inside }) => [
      row,
      ...inside.map((each) => each.row),
    ]);
    return shown.filter(({ id }) => ids.includes(id)).map(({ id }) => id);
  }

  /** The row right above another as the page shows them, or null at the top. */
  above(view: HouseholdView, id: string): { id: string; parentId: string } | null {
    let above: { id: string; parentId: string } | null = null;
    for (const { row, parentId, inside } of this.rows(view)) {
      if (row.id === id) return above;
      above = { id: row.id, parentId };
      for (const each of inside) {
        if (each.row.id === id) return above;
        above = { id: each.row.id, parentId: each.parentId };
      }
    }
    return null;
  }
}
