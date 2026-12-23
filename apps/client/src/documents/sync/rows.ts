import {
  type ItemHolds,
  itemsLinkedIn,
  nameClashProblem,
  spaceNameProblem,
} from "@foyer/shared/documents";
import type { DebtStatement } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type {
  BudgetDraft,
  BudgetDraftChange,
  BudgetVersion,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import type {
  GoogleConnection,
  OtherCalendar,
  OtherEvent,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import type { Household, Member } from "@foyer/shared/gen/foyer/documents/v1/household_pb";
import type { Drawing } from "@foyer/shared/gen/foyer/documents/v1/ink_pb";
import type { Item, Occurrence, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { type Row, RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { SpaceKind, type SpacePosition } from "@foyer/shared/gen/foyer/documents/v1/space_pb";

type BudgetPlan = { items: Item[]; lines: Line[]; statements: DebtStatement[] };

type Tables = {
  member: Member;
  item: Item;
  line: Line;
  tick: Tick;
  occurrence: Occurrence;
  spacePosition: SpacePosition;
  debtStatement: DebtStatement;
  budgetDraft: BudgetDraft;
  budgetDraftChange: BudgetDraftChange;
  budgetVersion: BudgetVersion;
  drawing: Drawing;
  googleConnection: GoogleConnection;
  otherCalendar: OtherCalendar;
  otherEvent: OtherEvent;
};

type Table = keyof Tables;

/** The household as a device has it: every row the member sees, by its id, or for an
 *  occurrence by `occurrenceId`, in one map for each kind. A map is replaced when something in it
 *  changes, never written to. */
export type Rows = { readonly [Kind in Table]: ReadonlyMap<string, Tables[Kind]> } & {
  readonly household: Household | null;
};

/** A household a device has nothing of yet. */
export const noRows: Rows = {
  household: null,
  member: new Map(),
  item: new Map(),
  line: new Map(),
  tick: new Map(),
  occurrence: new Map(),
  spacePosition: new Map(),
  debtStatement: new Map(),
  budgetDraft: new Map(),
  budgetDraftChange: new Map(),
  budgetVersion: new Map(),
  drawing: new Map(),
  googleConnection: new Map(),
  otherCalendar: new Map(),
  otherEvent: new Map(),
};

/** A row with where a device keeps it. */
export type KeptAt = { [Kind in Table]: { kind: Kind; key: string; row: Tables[Kind] } }[Table];

/** A line, or an item with everything in it: each row a deletion of it takes. */
export function rowsWithin(rows: Rows, id: string): KeptAt[] {
  const line = rows.line.get(id);
  if (line) return [{ kind: "line", key: id, row: line }];
  const first = rows.item.get(id);
  const items = first ? [first] : [];
  for (const parent of items) {
    for (const item of rows.item.values()) if (item.parentId === parent.id) items.push(item);
  }
  const ids = new Set(items.map((item) => item.id));
  const found: KeptAt[] = items.map((row) => ({ kind: "item", key: row.id, row }));
  for (const [key, row] of rows.line) {
    if (ids.has(row.parentId)) found.push({ kind: "line", key, row });
  }
  for (const kind of ["tick", "occurrence", "debtStatement", "drawing"] as const) {
    for (const [key, row] of rows[kind]) {
      if (ids.has(row.itemId)) found.push({ kind, key, row } as KeptAt);
    }
  }
  return found;
}

/** The Budget's own space, once the device has it. */
export function budgetSpaceOf({ item }: Rows): Item | undefined {
  for (const each of item.values()) if (each.space?.kind === SpaceKind.BUDGET) return each;
  return undefined;
}

/** The spaces people made that the member sees, archived ones among them. */
export function madeSpaces({ item }: Rows): Item[] {
  return [...item.values()].filter(({ space }) => space?.kind === SpaceKind.ORDINARY);
}

/** Why what's called `id` can't take a name, as a sentence, or null when it can. Only a space needs a
 *  name, and one no other space the member sees has. */
export function nameProblem(rows: Rows, id: string, name: string): string | null {
  if (!rows.item.get(id)?.space) return null;
  const others = madeSpaces(rows)
    .filter((space) => space.id !== id)
    .map(({ title, space }) => ({ name: title, archived: space?.archived ?? false }));
  return spaceNameProblem(name.trim()) ?? nameClashProblem(name.trim(), others);
}

/** What's in the Budget: its items, its lines, at its top and in its items, and all statements. */
export function planOf({ item, line, debtStatement }: Rows, budgetId: string): BudgetPlan {
  return {
    items: [...item.values()].filter(({ spaceId, space }) => spaceId === budgetId && !space),
    lines: [...line.values()].filter(({ spaceId }) => spaceId === budgetId),
    statements: [...debtStatement.values()],
  };
}

/** What an item holds that keeps it one, as far as a device can tell. */
export function holdsOf(rows: Rows, itemId: string): ItemHolds {
  const { item, line, tick, drawing } = rows;
  const some = <Row>(all: ReadonlyMap<string, Row>, is: (row: Row) => boolean) => {
    for (const row of all.values()) if (is(row)) return true;
    return false;
  };
  return {
    rows:
      some(item, ({ parentId }) => parentId === itemId) ||
      some(line, ({ parentId }) => parentId === itemId),
    ticks: some(tick, (each) => each.itemId === itemId),
    ink: some(drawing, (each) => each.itemId === itemId),
    links: some(line, ({ text }) => text.includes(itemId) && itemsLinkedIn(text).includes(itemId)),
  };
}

/** Changes some rows, copying only the maps it changes. */
export class RowsEditor {
  #rows: Rows;
  readonly #copied = new Set<Table>();

  constructor(rows: Rows) {
    this.#rows = rows;
  }

  /** The rows as changed so far. */
  get rows(): Rows {
    return this.#rows;
  }

  /** Puts a row in, in place of the one with its id. */
  set<Kind extends Table>(kind: Kind, id: string, row: Tables[Kind]): void {
    this.#map(kind).set(id, row);
  }

  /** Takes a row out. */
  delete(kind: Table, id: string): void {
    if (this.#rows[kind].has(id)) this.#map(kind).delete(id);
  }

  /** Changes what the household shares. */
  setHousehold(household: Household): void {
    this.#rows = { ...this.#rows, household };
  }

  /** Takes what the household sent: a row, or that one is gone, with everything that goes with it.
   *  Gives the keys, as `keyOf` makes them, of all that went. */
  take(row: Row["row"]): string[] {
    if (row.case === undefined) return [];
    if (row.case === "household") {
      this.setHousehold(row.value);
      return [];
    }
    if (row.case !== "gone") {
      this.set(row.case, idOf(row), row.value as Tables[Table]);
      return [];
    }
    const lost = this.#goesWith(row.value.kind, row.value.id);
    for (const [kind, id] of lost) this.delete(kind, id);
    return lost.map(([kind, id]) => `${kind}:${id}`);
  }

  #goesWith(gone: RowKind, id: string): [Table, string][] {
    if (gone !== RowKind.ITEM) {
      const kind = goneKinds[gone];
      const inCalendar = [...this.#rows.otherEvent.values()].filter(
        ({ calendarId }) => kind === "otherCalendar" && calendarId === id,
      );
      const events = inCalendar.map((event): [Table, string] => ["otherEvent", event.id]);
      return kind ? [[kind, id], ...events] : [];
    }
    const { item, line, tick, occurrence, debtStatement, drawing } = this.#rows;
    const items = new Set([id]);
    const lost: [Table, string][] = [];
    if (item.get(id)?.space) {
      for (const each of item.values()) if (each.spaceId === id) items.add(each.id);
      for (const each of line.values()) if (each.spaceId === id) lost.push(["line", each.id]);
      for (const each of drawing.values()) {
        if (each.spaceId === id) lost.push(["drawing", each.id]);
      }
    }
    for (const itemId of items) lost.push(["item", itemId]);
    for (const [kind, rows] of [
      ["tick", tick],
      ["occurrence", occurrence],
      ["debtStatement", debtStatement],
      ["drawing", drawing],
    ] as const) {
      for (const [key, each] of rows) if (items.has(each.itemId)) lost.push([kind, key]);
    }
    return lost;
  }

  #map<Kind extends Table>(kind: Kind): Map<string, Tables[Kind]> {
    if (!this.#copied.has(kind)) {
      this.#rows = { ...this.#rows, [kind]: new Map<string, unknown>(this.#rows[kind]) };
      this.#copied.add(kind);
    }
    return this.#rows[kind] as unknown as Map<string, Tables[Kind]>;
  }
}

/** The key a device keeps a row under, or for one that's gone, the key it was kept under. Null for a
 *  kind of row this app doesn't know. */
export function keyOf(row: Row["row"]): string | null {
  if (row.case === undefined) return null;
  if (row.case === "household") return "household:";
  if (row.case !== "gone") return `${row.case}:${idOf(row)}`;
  const kind = goneKinds[row.value.kind];
  return kind ? `${kind}:${row.value.id}` : null;
}

const goneKinds: { [Kind in RowKind]?: Table } = {
  [RowKind.ITEM]: "item",
  [RowKind.LINE]: "line",
  [RowKind.TICK]: "tick",
  [RowKind.DEBT_STATEMENT]: "debtStatement",
  [RowKind.BUDGET_DRAFT]: "budgetDraft",
  [RowKind.BUDGET_DRAFT_CHANGE]: "budgetDraftChange",
  [RowKind.GOOGLE_CONNECTION]: "googleConnection",
  [RowKind.OTHER_CALENDAR]: "otherCalendar",
  [RowKind.OTHER_EVENT]: "otherEvent",
};

/** The id a device gives one date of something that repeats, moved or skipped on its own. */
export function occurrenceId(itemId: string, occurrence: string): string {
  return `${itemId} ${occurrence}`;
}

function idOf(row: Extract<Row["row"], { case: Table }>): string {
  if (row.case === "occurrence") return occurrenceId(row.value.itemId, row.value.occurrence);
  if (row.case === "googleConnection") return row.value.memberId;
  return row.case === "spacePosition" ? row.value.spaceId : row.value.id;
}
