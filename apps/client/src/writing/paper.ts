import { type ChangeValue, type DocumentRow, isDoneBy, type Written } from "@foyer/shared";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { Hue } from "../design/colours";
import type { ItemIcon } from "../design/item-icons";
import { Store } from "../frame/store";
import { clock } from "../household/clock";
import { lastDoneIn } from "../household/done-tasks";
import type { HouseholdView } from "../household/view";

/** A row as a page shows it, with what's inside it when it's unfolded. */
export type ShownRow = { row: DocumentRow; parentId: string; inside: readonly ShownRow[] };

/** A row that held ones can land after. One that `stays` heads the page's own list, so it's never
 *  held, and nothing lands above the first. */
export type LandingRow = { id: string; parentId: string; isItem: boolean; stays?: boolean };

/** Somewhere rows can be sent, as the app shows it, with the icon of a space that has one. */
export type SendingPlace = { id: string; name: string; hue: Hue; icon?: ItemIcon | null };

/** Which rows move, what that changes, and the name of where they go when it's somewhere else. */
export type MovedRows = { ids: string[]; changes: ChangeValue[]; into: string | null };

/** What writing and moving rows do on a page whose rows aren't like those of other documents, such
 *  as one of the Budget's or someone's Habits. Nothing from elsewhere goes on it. */
export type ListRules = {
  /** Whether the page can change while the household can't be reached. */
  changesOffline: boolean;
  /** Whether only a row someone just added is typed in where it is. */
  typesOnlyNew: boolean;
  /** Starts a row at the end of the page. */
  atEnd: (view: HouseholdView) => Written | null;
  /** Starts a row right after another. */
  after: (view: HouseholdView, id: string) => Written | null;
  /** Makes what starts with "# " a heading, when it can be one. */
  asHeading: (view: HouseholdView, id: string) => Written | null;
  /** The rows that move along with one, itself included, or none when it can't move. */
  movesAlong: (view: HouseholdView, id: string) => string[];
  /** Moves rows after one that they can land after, or for null, to the start of the page. */
  land: (view: HouseholdView, ids: readonly string[], after: string | null) => MovedRows | null;
  /** Moves rows past the row above them, or below. */
  step: (view: HouseholdView, ids: readonly string[], way: "up" | "down") => MovedRows | null;
  /** Where rows of the page can be sent, or none when they stay on it. */
  places: readonly SendingPlace[];
  /** Sends rows to one of those places. */
  send: (view: HouseholdView, ids: readonly string[], placeId: string) => MovedRows | null;
};

/** One page while it's open: which of its items are unfolded, and what was typed on it. */
export class Paper {
  /** The item the page is of, or the place, when it lists what's on a day. */
  readonly id: string;
  /** What the page goes by where someone is: the item's id, or that of a place, such as "inbox". */
  readonly pageId: string;
  /** The day whose things the page lists, or null on an item's own page. */
  readonly day: string | null;
  /** The days it shows with that one, as the calendar does, or null when it only shows that. */
  readonly around: "week" | "month" | null;
  /** The column that what's over the page lies on while someone types there, by its page's id. */
  readonly toolsOver: string;
  /** When it opened, in milliseconds since 1970. */
  readonly since = Date.now();
  /** When what's done was last put away on the page of a space that hides its done tasks, in
   *  milliseconds since 1970. What's done later stays in sight until the next time. */
  readonly putAwayAt = new Store(this.since);
  /** Whether the one who has the page open looks at the done tasks its space hides, until they leave
   *  the page. */
  readonly looksAtDone = new Store(false);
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
    {
      day = null,
      around = null,
      toolsOver = pageId,
      onlyWords = false,
    }: {
      day?: string | null;
      around?: "week" | "month" | null;
      toolsOver?: string;
      onlyWords?: boolean;
    } = {},
  ) {
    this.id = id;
    this.pageId = pageId;
    this.day = day;
    this.around = around;
    this.toolsOver = toolsOver;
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

  /** Whether it's the page of a space that hides its done tasks. */
  hidesDone(view: HouseholdView): boolean {
    const { space } = view.item(this.id) ?? {};
    return space?.kind === SpaceKind.ORDINARY && !space.showDone;
  }

  /** Whether the page leaves out something because it's done and was put away. */
  leavesOut(view: HouseholdView, id: string): boolean {
    const leaves = this.hidesDone(view) && !this.looksAtDone.get();
    const item = leaves ? view.item(id) : undefined;
    return item !== undefined && isDoneBy(view, item, clock.get(), this.putAwayAt.get());
  }

  /** The rows of the page's own document, or of an item on it, without those the page leaves out. */
  rowsIn(view: HouseholdView, parentId = this.id): readonly DocumentRow[] {
    const rows = view.rowsIn(parentId);
    return this.hidesDone(view) ? rows.filter(({ id }) => !this.leavesOut(view, id)) : rows;
  }

  /** When something on the page was last done that isn't put away yet, in milliseconds since 1970,
   *  or null when nothing was. */
  lastDone(view: HouseholdView): number | null {
    const last = lastDoneIn(view, this.id, clock.get());
    return last > this.putAwayAt.get() ? last : null;
  }

  /** Puts away what's done, for a space that hides its done tasks. */
  putAway(view: HouseholdView) {
    this.putAwayAt.set(this.lastDone(view) ?? this.putAwayAt.get());
  }

  /** How many done tasks the page leaves out, on it and in its items, or while someone looks at them,
   *  how many it would. What's inside one of them isn't counted. */
  hiddenDone(view: HouseholdView): number {
    if (!this.hidesDone(view)) return 0;
    const by = this.looksAtDone.get() ? Number.POSITIVE_INFINITY : this.putAwayAt.get();
    const isHidden = (row: DocumentRow) =>
      row.is === "item" && isDoneBy(view, row.item, clock.get(), by);
    return view
      .rowsIn(this.id)
      .flatMap((row) => (row.is === "line" || isHidden(row) ? [row] : view.rowsIn(row.id)))
      .filter(isHidden).length;
  }

  /** Shows the done tasks its space hides, or puts them all away again. */
  lookAtDone(view: HouseholdView, looks: boolean) {
    if (!looks) this.putAway(view);
    this.looksAtDone.set(looks);
  }

  /** The rows as the page shows them. Under an unfolded item are the items in it, and the lines
   *  someone typed there since the page opened. */
  rows(view: HouseholdView): ShownRow[] {
    const unfolded = this.unfolded.get();
    return this.rowsIn(view).map((row) => ({
      row,
      parentId: this.id,
      inside:
        row.is === "item" && unfolded.has(row.id)
          ? this.rowsIn(view, row.id)
              .filter((each) => each.is === "item" || this.typed.has(each.id))
              .map((each) => ({ row: each, parentId: row.id, inside: [] }))
          : [],
    }));
  }

  /** What held rows can land after, in the order the page shows it. */
  landingRows(view: HouseholdView): LandingRow[] {
    return this.rows(view).flatMap((each) =>
      [each, ...each.inside].map(({ row, parentId }) => ({
        id: row.id,
        parentId,
        isItem: row.is === "item",
      })),
    );
  }

  /** These rows in the order the page shows them, without those it doesn't. */
  inOrder(view: HouseholdView, ids: readonly string[]): string[] {
    if (this.day !== null) return [...ids];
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
