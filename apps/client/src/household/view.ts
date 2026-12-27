import {
  type ChangedDate,
  type Clock,
  canBeTicked,
  currentOccurrence,
  type DatedHousehold,
  type DocumentRow,
  documentRows,
  mentionsOf,
  type OccurrenceValue,
  occurrenceNow,
  type SeriesHistory,
  spacesInOrder,
} from "@foyer/shared";
import type { Item, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { budgetSpaceOf, type Rows } from "../sync/rows";
import type { OpenDraft } from "./drafted";

export type { Clock } from "@foyer/shared";

/** The household as pages read it: its rows, found by what they're in. It never changes. What's
 *  the same as in the view `before` is the same object. */
export class HouseholdView implements DatedHousehold {
  readonly rows: Rows;
  /** The draft of the Budget laid over the plan, or null when this is the plan. */
  readonly draft: OpenDraft | null;
  readonly #before: ReadonlyMap<string, readonly DocumentRow[]>;
  readonly #documents = new Map<string, readonly DocumentRow[]>();
  readonly #histories = new Map<string, SeriesHistory>();
  readonly #inside: ReadonlyMap<string, { items: Item[]; lines: Line[] }>;
  readonly #ticks: ReadonlyMap<string, readonly Tick[]>;
  readonly #changed: ReadonlyMap<string, readonly ChangedDate[]>;
  readonly #mentions: Map<string, readonly string[]>;
  #budget: Item | undefined;
  #habits: Item | undefined;
  #puzzle: Item | undefined;

  constructor(rows: Rows, before: HouseholdView | null = null, draft: OpenDraft | null = null) {
    this.rows = rows;
    this.draft = draft;
    this.#before = before ? before.#documents : new Map();
    const same = before?.rows;
    this.#inside =
      same?.item === rows.item && same.line === rows.line && before
        ? before.#inside
        : insideOf(rows);
    this.#ticks = same?.tick === rows.tick && before ? before.#ticks : byItem(rows.tick);
    this.#changed =
      same?.occurrence === rows.occurrence && before ? before.#changed : byItem(rows.occurrence);
    this.#mentions = same?.line === rows.line && before ? before.#mentions : new Map();
  }

  /** Every item the member sees, the spaces among them. */
  get items(): Iterable<Item> {
    return this.rows.item.values();
  }

  /** An item, or a space, or undefined when the member sees none with this id. */
  item(id: string): Item | undefined {
    return this.rows.item.get(id);
  }

  /** Whether the member sees an item or a line with this id. */
  has(id: string): boolean {
    return this.rows.item.has(id) || this.rows.line.has(id);
  }

  /** The rows of an item's document, in order, without those an open draft takes out. */
  rowsIn(itemId: string): readonly DocumentRow[] {
    const known = this.#documents.get(itemId);
    if (known) return known;
    const { items, lines } = this.#inside.get(itemId) ?? { items: [], lines: [] };
    const { marks } = this.draft ?? {};
    const all = documentRows(itemId, items, lines);
    const made = marks ? all.filter(({ id }) => marks.get(id) !== "removed") : all;
    const last = this.#before.get(itemId);
    const rows = last && isSameRows(last, made) ? last : made;
    this.#documents.set(itemId, rows);
    return rows;
  }

  /** The ids of everything in an item's document, also of what isn't one of its rows. */
  idsInside(itemId: string): string[] {
    const { items, lines } = this.#inside.get(itemId) ?? { items: [], lines: [] };
    return [...items, ...lines].map(({ id }) => id);
  }

  /** The ids of the documents that link to an item, of those the member sees. */
  mentionsOf(itemId: string): readonly string[] {
    const known = this.#mentions.get(itemId);
    if (known) return known;
    const found = mentionsOf(this.rows.line.values(), itemId);
    this.#mentions.set(itemId, found);
    return found;
  }

  /** The household as it is, without the draft someone is trying out. */
  get asPlanned(): HouseholdView {
    return this.draft?.plan ?? this;
  }

  /** The Budget's space, once the device has it. */
  get budget(): Item | undefined {
    this.#budget ??= budgetSpaceOf(this.rows);
    return this.#budget;
  }

  /** The member's own Inbox, once the device has it. */
  get inbox(): Item | undefined {
    return this.#spaceOf(SpaceKind.INBOX);
  }

  /** The member's own Habits, once the device has it. */
  get habits(): Item | undefined {
    this.#habits ??= this.#spaceOf(SpaceKind.HABITS);
    return this.#habits;
  }

  /** The member's daily puzzle, once the device has it. It's none of the rows of their Habits. */
  get puzzle(): Item | undefined {
    if (this.#puzzle === undefined) {
      const { items } = this.#inside.get(this.habits?.id ?? "") ?? { items: [] };
      this.#puzzle = items.find(({ habit }) => habit?.puzzle);
    }
    return this.#puzzle;
  }

  /** Whether the member has the calendar's month show the events of their other Google calendars, as
   *  its week and its days always do. */
  get showsOthersInMonth(): boolean {
    return [...this.rows.googleConnection.values()].some(({ othersInMonth }) => othersInMonth);
  }

  /** The spaces people made, as the member ordered them, without the archived ones. */
  get spaces(): Item[] {
    return this.everySpace.filter(({ space }) => !space?.archived);
  }

  /** The spaces people made, as the member ordered them, archived ones in their places too. */
  get everySpace(): Item[] {
    return spacesInOrder(this.rows.item.values(), this.rows.spacePosition.values());
  }

  /** The ticks a task or a habit has. */
  ticksOf(itemId: string): readonly Tick[] {
    return this.#ticks.get(itemId) ?? [];
  }

  /** The tick a task has for now, or a habit for today, or null while it's still to do, or for
   *  anything else. */
  tickNow(item: Item, clock: Clock): Tick | null {
    const ticks = canBeTicked(item) ? this.ticksOf(item.id) : [];
    if (ticks.length === 0) return null;
    const now = this.occurrenceOf(item, clock);
    return ticks.find(({ occurrence }) => occurrence === now) ?? null;
  }

  /** What became of single dates of something that repeats. */
  historyOf(itemId: string): SeriesHistory {
    const known = this.#histories.get(itemId);
    if (known) return known;
    const history = {
      changed: this.#changed.get(itemId) ?? [],
      ticked: this.ticksOf(itemId).map(({ occurrence }) => occurrence),
    };
    this.#histories.set(itemId, history);
    return history;
  }

  /** The date an item is on now, or null without one. */
  currentOf(item: Item, { today, timeZone }: Clock): OccurrenceValue | null {
    return currentOccurrence(item, this.historyOf(item.id), today, timeZone);
  }

  /** The occurrence a tick on a task is for now: its own, or of what it's inside. One on a habit is
   *  for today. */
  occurrenceOf(item: Item, clock: Clock): string {
    return item.habit ? clock.today : occurrenceNow(this, item, clock);
  }

  #spaceOf(kind: SpaceKind): Item | undefined {
    for (const item of this.rows.item.values()) if (item.space?.kind === kind) return item;
    return undefined;
  }

  /** The ids of what a page is in, from the space down to the page itself, or null when some of it
   *  isn't there. In the Budget, a heading has a page too. The daily puzzle has no document. */
  wayTo(id: string): string[] | null {
    const line = this.rows.line.get(id);
    if (line) return line.budgetKind ? [line.parentId, id] : null;
    if (this.item(id)?.habit?.puzzle) return null;
    const way: string[] = [];
    for (let at = this.item(id); at; at = this.item(at.parentId)) {
      if (way.includes(at.id)) return null;
      way.unshift(at.id);
      if (at.space) return way;
    }
    return null;
  }
}

function insideOf(rows: Rows): Map<string, { items: Item[]; lines: Line[] }> {
  const inside = new Map<string, { items: Item[]; lines: Line[] }>();
  const of = (parentId: string) => {
    const known = inside.get(parentId) ?? { items: [], lines: [] };
    inside.set(parentId, known);
    return known;
  };
  for (const item of rows.item.values())
    if (item.parentId !== "") of(item.parentId).items.push(item);
  for (const line of rows.line.values()) of(line.parentId).lines.push(line);
  return inside;
}

function byItem<Row extends { itemId: string }>(
  rows: ReadonlyMap<string, Row>,
): Map<string, Row[]> {
  const found = new Map<string, Row[]>();
  for (const row of rows.values()) {
    const known = found.get(row.itemId);
    if (known) known.push(row);
    else found.set(row.itemId, [row]);
  }
  return found;
}

function isSameRows(one: readonly DocumentRow[], other: readonly DocumentRow[]): boolean {
  return (
    one.length === other.length &&
    one.every((row, index) => {
      const same = other[index];
      if (row.is === "item") return same?.is === "item" && same.item === row.item;
      return same?.is === "line" && same.line === row.line;
    })
  );
}
