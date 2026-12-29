import {
  type Clock,
  canBeTicked,
  currentOccurrence,
  type DatedHousehold,
  type DocumentRow,
  dayIn,
  documentRows,
  mentionsOf,
  type OccurrenceValue,
  occurrenceNow,
  type SeriesHistory,
  spacesInOrder,
  type TickedHousehold,
} from "@foyer/shared";
import type { DebtStatement } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Item, Occurrence, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { finds } from "./act";
import { type RowKindSent, type RowSent, rowsOfItem, rowsSeenBy } from "./rows";

/** What the Budget holds instead of what's stored, such as with a draft laid over it. */
export type BudgetHeld = { items: Item[]; lines: Line[]; statements: DebtStatement[] };

/** Whose view of the household it is, where that's stored, the day it is for them, and who is writing
 *  in which line or title: members' ids, by the thing's. */
export type Viewing = {
  sql: SqlStorage;
  memberId: string;
  clock: Clock;
  writers: () => ReadonlyMap<string, string>;
};

/** The day it is now in a time zone, and that zone, or UTC for an empty one. */
export function clockOf(timeZone: string): Clock {
  const known = timeZone || "UTC";
  return { today: dayIn(Date.now(), known), timeZone: known };
}

/** The household as one member sees it at a moment, read from its storage a part at a time, as each
 *  is asked for. What they can't see isn't there, like what's deleted. */
export class MemberView implements Omit<DatedHousehold, "items">, TickedHousehold {
  readonly memberId: string;
  readonly clock: Clock;
  readonly #viewing: Viewing;
  readonly #sql: SqlStorage;
  readonly #held: BudgetHeld | null;
  readonly #items = new Map<string, Item | null>();
  readonly #rows = new Map<string, readonly DocumentRow[]>();
  readonly #ticks = new Map<string, readonly Tick[]>();
  readonly #histories = new Map<string, SeriesHistory>();
  readonly #names = new Map<string, string>();
  #spaces: readonly Item[] | undefined;
  #everySpace: readonly Item[] | undefined;
  #currency: string | undefined;
  #writers: ReadonlyMap<string, string> | undefined;

  constructor(viewing: Viewing, held: BudgetHeld | null = null) {
    this.#viewing = viewing;
    this.#sql = viewing.sql;
    this.memberId = viewing.memberId;
    this.clock = viewing.clock;
    this.#held = held;
    for (const item of held?.items ?? []) this.#items.set(item.id, item);
  }

  /** The same household on a day, with the Budget holding something else. */
  withBudget(held: BudgetHeld, today = this.clock.today): MemberView {
    return new MemberView({ ...this.#viewing, clock: { ...this.clock, today } }, held);
  }

  /** The rows of a kind that the member sees and `where` holds for, as `rowsSeenBy` takes it. */
  read<Kind extends RowKindSent>(
    kind: Kind,
    where?: string,
    ...values: SqlStorageValue[]
  ): RowSent<Kind>[] {
    return rowsSeenBy(this.#sql, this.memberId, kind, where, ...values);
  }

  /** An item or a space, or undefined when the member sees none with this id. */
  item(id: string): Item | undefined {
    if (id === "") return undefined;
    const known = this.#items.get(id);
    if (known !== undefined) return known ?? undefined;
    const [found] = this.#noted(this.read("item", "items.id = ?2", id));
    if (!found) this.#items.set(id, null);
    return found;
  }

  /** A line, or undefined when the member sees none with this id. */
  line(id: string): Line | undefined {
    return this.read("line", "lines.id = ?2", id)[0];
  }

  /** Every space the member sees but their Habits: their Inbox, those people made in the member's
   *  order, archived ones in their places, and the Budget. */
  get everySpace(): readonly Item[] {
    if (!this.#everySpace) {
      const spaces = this.#allSpaces;
      const of = (kind: SpaceKind) => spaces.filter(({ space }) => space?.kind === kind);
      const made = spacesInOrder(spaces, this.read("spacePosition"));
      this.#everySpace = [...of(SpaceKind.INBOX), ...made, ...of(SpaceKind.BUDGET)];
    }
    return this.#everySpace;
  }

  /** The spaces people made, in the member's order, without the archived ones. */
  get spaces(): Item[] {
    return this.everySpace.filter(
      ({ space }) => space?.kind === SpaceKind.ORDINARY && !space.archived,
    );
  }

  get budget(): Item {
    return this.everySpace.find(({ space }) => space?.kind === SpaceKind.BUDGET) as Item;
  }

  /** The member's Habits, which hold their habits. */
  get habits(): Item {
    return this.#allSpaces.find(({ space }) => space?.kind === SpaceKind.HABITS) as Item;
  }

  /** The member's daily puzzle, which comes before their habits. */
  get puzzle(): Item {
    return this.#itemsIn(this.habits.id).find(({ habit }) => habit?.puzzle) as Item;
  }

  get budgetHeld(): BudgetHeld {
    if (this.#held) return this.#held;
    const { id } = this.budget;
    return {
      items: this.#noted(this.read("item", "items.space_id = ?2 AND items.id != ?2", id)),
      lines: this.read("line", "lines.space_id = ?2", id),
      statements: this.read("debtStatement"),
    };
  }

  /** The household's currency, or empty until it has one. */
  get currency(): string {
    this.#currency ??= this.read("household")[0]?.currency ?? "";
    return this.#currency;
  }

  nameOf(memberId: string): string {
    if (this.#names.size === 0) {
      for (const { id, name } of this.read("member")) this.#names.set(id, name);
    }
    return this.#names.get(memberId) ?? "";
  }

  /** The name of whoever is writing in a line or an item's title now, or empty. */
  writerOf(id: string): string {
    this.#writers ??= this.#viewing.writers();
    const memberId = this.#writers.get(id);
    return memberId === undefined ? "" : this.nameOf(memberId) || "Someone";
  }

  /** Everything with a date, for a calendar. */
  dated(): DatedHousehold {
    return this.#among(this.#noted(this.read("item", "items.starts != ''")));
  }

  /** The items whose parent an item is, whether or not they're rows of its document. */
  inside(itemId: string): DatedHousehold {
    return this.#among(this.#itemsIn(itemId));
  }

  /** Everything with a date in a space, however deep in it. */
  datedIn(spaceId: string): DatedHousehold {
    const dated = this.read("item", "items.space_id = ?2 AND items.starts != ''", spaceId);
    return this.#among(this.#noted(dated));
  }

  /** The rows of an item's document, in order. */
  rowsIn(itemId: string): readonly DocumentRow[] {
    const known = this.#rows.get(itemId);
    if (known) return known;
    const lines = this.#holds(itemId)
      ? this.#held?.lines.filter(({ parentId }) => parentId === itemId)
      : this.read("line", "lines.parent_id = ?2", itemId);
    const rows = documentRows(itemId, this.#itemsIn(itemId), lines ?? []);
    this.#rows.set(itemId, rows);
    return rows;
  }

  /** The ids of everything whose parent an item is, whether or not it's a row of its document. */
  idsInside(itemId: string): string[] {
    const inside = (table: string) =>
      `SELECT id FROM ${table} WHERE parent_id = ?1 AND deleted_at IS NULL`;
    return this.#sql
      .exec<{ id: string }>(`${inside("items")} UNION ALL ${inside("lines")}`, itemId)
      .toArray()
      .map(({ id }) => id);
  }

  /** Whether an item's document holds anything. */
  holdsMore({ id, googleDescription }: Item): boolean {
    if (googleDescription !== "") return true;
    if (this.#holds(id) || this.#rows.has(id)) return this.rowsIn(id).length > 0;
    const inside = (table: string) =>
      `SELECT 1 FROM ${table} WHERE parent_id = ?1 AND deleted_at IS NULL`;
    return finds(this.#sql, `${inside("items")} UNION ALL ${inside("lines")}`, id);
  }

  /** What an item is in, from its space down to its parent. */
  wayTo(item: Item): Item[] {
    const way: Item[] = [];
    for (let at = this.item(item.parentId); at && !way.includes(at); at = this.item(at.parentId)) {
      way.unshift(at);
    }
    return way;
  }

  /** The items with a line that links to an item, but for itself. */
  mentionsOf(itemId: string): Item[] {
    const linking = "instr(lines.text, '](item:') > 0 AND instr(lines.text, ?2) > 0";
    return mentionsOf(this.read("line", linking, itemId), itemId).flatMap(
      (id) => this.item(id) ?? [],
    );
  }

  ticksOf(itemId: string): readonly Tick[] {
    const known = this.#ticks.get(itemId);
    if (known) return known;
    const ticks = rowsOfItem(this.#sql, itemId, "tick");
    this.#ticks.set(itemId, ticks);
    return ticks;
  }

  /** The tick a task has for now, or a habit for today, or null while it's still to do, or for
   *  anything else. */
  tickNow(item: Item): Tick | null {
    if (!canBeTicked(item) || this.ticksOf(item.id).length === 0) return null;
    const now = item.habit ? this.clock.today : this.occurrenceOf(item);
    return this.ticksOf(item.id).find(({ occurrence }) => occurrence === now) ?? null;
  }

  /** What became of single dates of something that repeats. */
  historyOf(itemId: string): SeriesHistory {
    const known = this.#histories.get(itemId);
    if (known) return known;
    const repeats = (this.item(itemId)?.repeat ?? "") !== "";
    const history = repeats
      ? {
          changed: this.changedDatesOf(itemId),
          ticked: this.ticksOf(itemId).map(({ occurrence }) => occurrence),
        }
      : {};
    this.#histories.set(itemId, history);
    return history;
  }

  /** The dates of something that repeats that were moved or skipped on their own. */
  changedDatesOf(itemId: string): Occurrence[] {
    return rowsOfItem(this.#sql, itemId, "occurrence");
  }

  /** The date an item is on now, or null without one. */
  currentOf(item: Item): OccurrenceValue | null {
    const { today, timeZone } = this.clock;
    return currentOccurrence(item, this.historyOf(item.id), today, timeZone);
  }

  /** The occurrence a tick on a task is for now: its own, or of what it's inside. */
  occurrenceOf(item: Item): string {
    return occurrenceNow(this, item, this.clock);
  }

  statementsOf(itemId: string): DebtStatement[] {
    return this.#held
      ? this.#held.statements.filter((statement) => statement.itemId === itemId)
      : rowsOfItem(this.#sql, itemId, "debtStatement");
  }

  get #allSpaces(): readonly Item[] {
    this.#spaces ??= this.#noted(this.read("item", "items.parent_id IS NULL"));
    return this.#spaces;
  }

  #among(items: Iterable<Item>): DatedHousehold {
    return {
      items,
      spaces: this.spaces,
      item: (id) => this.item(id),
      historyOf: (id) => this.historyOf(id),
      ticksOf: (id) => this.ticksOf(id),
      occurrenceOf: (item) => this.occurrenceOf(item),
    };
  }

  #itemsIn(itemId: string): Item[] {
    if (this.#holds(itemId)) {
      return this.#held?.items.filter(({ parentId }) => parentId === itemId) ?? [];
    }
    return this.#noted(this.read("item", "items.parent_id = ?2", itemId));
  }

  #holds(itemId: string): boolean {
    return this.#held?.items.some(({ id }) => id === itemId) ?? false;
  }

  #noted(items: Item[]): Item[] {
    return items.map((item) => {
      const known = this.#items.get(item.id);
      if (known) return known;
      this.#items.set(item.id, item);
      return item;
    });
  }
}
