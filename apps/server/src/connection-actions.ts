import { create, equals, fromBinary, toBinary } from "@bufbuild/protobuf";
import {
  type ChangeValue,
  idsChangedBy,
  newId,
  type Things,
  takesBack,
  type WhenValue,
} from "@foyer/shared";
import type { Change } from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import {
  type ActionReversal,
  ActionReversalSchema,
} from "@foyer/shared/gen/foyer/documents/v1/connection_pb";
import type { Item, Occurrence, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { type Row, RowSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { first, HeldElsewhere, insert, Refusal, refuse } from "./act";
import { nameOfThing } from "./api/naming";
import { makeChanges } from "./changes";
import { clockOf, MemberView } from "./member-view";
import { latestSeq } from "./rows";

const day = 24 * 60 * 60 * 1000;

/** How long something a connection did can be undone, and is listed. */
export const actionLifetime = 30 * day;

/** How long it's kept: a day more, so that what's over is erased once a day at most. */
export const actionKept = actionLifetime + day;

const mostBytes = 1_500_000;

/** Something a connection did, undone as a whole. */
export type Action = { id: string; at: number; what: string; undone: boolean };

/** An action while it's being done. */
export type Doing = {
  /** The household as the connection's member sees it, with what's done so far. */
  readonly view: MemberView;
  /** Makes changes in order. One that can't be made undoes the whole action. */
  make(changes: readonly ChangeValue[]): void;
};

/** What an action did, in words, and the ids of what its answer tells of. */
export type Did = { what: string; about: readonly string[] };

/** An action once it's done, or null when it changed nothing, what it was about, and the household
 *  since. */
export type Done = { action: Action | null; about: readonly string[]; view: MemberView };

/** What came of undoing an action: the action as undone, or why it stays as it is, and whether that's
 *  only for now. */
export type Undone = { action: Action } | { stays: string; onlyForNow: boolean };

/** Whom a connection acts for, the days it goes by, and who reads what's said of its actions. */
export type ConnectionActing = {
  storage: DurableObjectStorage;
  connectionId: string;
  memberId: string;
  timeZone: string;
  readBy: "program" | "member";
};

/** What actions need of the household: who is writing in which line, and to pass on what changed
 *  since a number. */
export type HouseholdOfActions = {
  writers: () => ReadonlyMap<string, string>;
  changed: (since: number, ids: readonly string[]) => void;
};

type StoredAction = {
  id: string;
  connection_id: string;
  at: number;
  what: string;
  undone: number;
};

const columns = "id, connection_id, at, what, undone";

/** What one connection does in the household as its member. Each action is done whole or not at all,
 *  and once however often it's sent, and can be undone for `actionLifetime`. */
export class ConnectionActions {
  readonly #as: ConnectionActing;
  readonly #household: HouseholdOfActions;

  constructor(as: ConnectionActing, household: HouseholdOfActions) {
    this.#as = as;
    this.#household = household;
  }

  /** The last things it did, newest first, and whether there are more than `most`. */
  list(most: number): { actions: Action[]; more: boolean } {
    const found = this.#sql
      .exec<StoredAction>(
        `SELECT ${columns} FROM connection_actions WHERE connection_id = ? AND at > ?
         ORDER BY at DESC, rowid DESC LIMIT ?`,
        this.#as.connectionId,
        Date.now() - actionLifetime,
        most + 1,
      )
      .toArray();
    return { actions: found.slice(0, most).map(shown), more: found.length > most };
  }

  /** Does something as one action with an id, or with a new one when that's empty. One that was done
   *  already isn't done again. Refuses it when any of it can't be done. */
  do(actionId: string, work: (doing: Doing) => Did): Done {
    const { connectionId, storage } = this.#as;
    const known = actionId === "" ? null : this.#stored(actionId);
    if (known) {
      if (known.connection_id !== connectionId) {
        refuse("Another action has this id already. Make a new id for each action.");
      }
      return { action: shown(known), about: this.#reversalOf(known.id).about, view: this.#view() };
    }
    const id = actionId || newId();
    const since = latestSeq(this.#sql);
    const making = this.#making();
    const done = this.#orRefused(making, () =>
      storage.transactionSync((): Done => {
        const { what, about } = work(making);
        const reversal = making.reversal(about);
        if (!reversal) return { action: null, about, view: making.view };
        const bytes = toBinary(ActionReversalSchema, reversal);
        if (bytes.length > mostBytes) refuse("That's too much at once. Do it in parts.");
        const at = Date.now();
        insert(this.#sql, "connection_actions", {
          id,
          connection_id: connectionId,
          at,
          what,
          reversal: new Uint8Array(bytes).buffer,
        });
        return { action: { id, at, what, undone: false }, about, view: making.view };
      }),
    );
    this.#household.changed(since, making.ids);
    return done;
  }

  /** Takes back one action, and nothing done since, unless what it changed has changed again. Null
   *  when the connection did nothing with this id that can still be undone. */
  undo(actionId: string): Undone | null {
    const known = this.#stored(actionId);
    if (known?.connection_id !== this.#as.connectionId) return null;
    if (known.at <= Date.now() - actionLifetime) return null;
    const action = { ...shown(known), undone: true };
    if (known.undone !== 0) return { action };
    const since = latestSeq(this.#sql);
    const making = this.#making();
    try {
      this.#orRefused(making, () =>
        this.#as.storage.transactionSync(() => {
          this.#takeBack(known, making);
          this.#sql.exec("UPDATE connection_actions SET undone = 1 WHERE id = ?", known.id);
        }),
      );
    } catch (error) {
      if (error instanceof Refusal) {
        return { stays: error.message, onlyForNow: error instanceof OnlyForNow };
      }
      throw error;
    }
    this.#household.changed(since, making.ids);
    return { action };
  }

  get #sql(): SqlStorage {
    return this.#as.storage.sql;
  }

  #view(): MemberView {
    return new MemberView(this.#sql, this.#as.memberId, clockOf(this.#as.timeZone));
  }

  #making(): Making {
    const heldElsewhere = new Set(this.#household.writers().keys());
    const from = { sql: this.#sql, memberId: this.#as.memberId, now: Date.now(), heldElsewhere };
    return new Making(
      () => this.#view(),
      (changes) => makeChanges(changes, from),
    );
  }

  #stored(id: string): StoredAction | null {
    const query = `SELECT ${columns} FROM connection_actions WHERE id = ?`;
    return first<StoredAction>(this.#sql, query, id);
  }

  #reversalOf(id: string): ActionReversal {
    const { reversal } = this.#sql
      .exec<{ reversal: ArrayBuffer }>("SELECT reversal FROM connection_actions WHERE id = ?", id)
      .one();
    return fromBinary(ActionReversalSchema, new Uint8Array(reversal));
  }

  #orRefused<Result>(making: Making, work: () => Result): Result {
    try {
      return work();
    } catch (error) {
      if (!(error instanceof HeldElsewhere)) throw error;
      const view = this.#view();
      const writer = this.#household.writers().get(error.lineId) ?? "";
      const name = nameOfThing(view, error.lineId);
      const cannot = this.#as.readBy === "member" ? "can’t" : "can't";
      making.forget();
      throw new OnlyForNow(
        `${this.#who(writer, "is")} writing in ${name} now, so it ${cannot} change. Try again in a minute.`,
      );
    }
  }

  #takeBack(action: StoredAction, making: Making): void {
    const { changes, before, after } = this.#reversalOf(action.id);
    const values = changes.map(({ change }) => change);
    const [was, left] = [touchedIn(before), touchedIn(after)];
    const { today } = making.view.clock;
    const undoing = takesBack(thingsIn(was), thingsIn(left), values, today);
    const now = touched(making.view, values);
    if (!isAsLeft(was, left, now, making.view) || !undoing.isAsLeft(thingsIn(now))) {
      throw this.#whyItStays(action, left, now, values);
    }
    making.make(undoing.changes);
    const back = touched(making.view, values);
    const isBack = [...was.keys(), ...left.keys()].every((key) => {
      return !isThing(key) || was.get(key)?.case === back.get(key)?.case;
    });
    if (!isBack) refuse(changedSince);
  }

  #whyItStays(action: StoredAction, left: Touched, now: Touched, values: ChangeValue[]): Refusal {
    const gone = [...left.keys()].find((key) => isThing(key) && !now.has(key));
    if (gone !== undefined) {
      const deletedBy = this.#deleterOf(gone);
      if (deletedBy) {
        return new Refusal(`${this.#who(deletedBy, "has")} deleted it since, so it stays.`);
      }
    }
    const later = this.#laterOn(action, new Set(values.flatMap(idsChangedBy)));
    if (later) {
      const named = this.#as.readBy === "member" ? later.what : `${later.what} (${later.id})`;
      return new OnlyForNow(
        `It has changed since with a later action: ${named}. Undo that one first.`,
      );
    }
    for (const [key, row] of now) {
      if (row.case !== "tick" || isSame(row, left.get(key))) continue;
      return new Refusal(`${this.#who(row.value.doneBy, "has")} ticked it since, so it stays.`);
    }
    return new Refusal(changedSince);
  }

  #deleterOf(id: string): string | null {
    const query = `SELECT deleted_by FROM items WHERE id = ?1 AND deleted_at IS NOT NULL
      UNION ALL SELECT deleted_by FROM lines WHERE id = ?1 AND deleted_at IS NOT NULL`;
    return first<{ deleted_by: string }>(this.#sql, query, id)?.deleted_by ?? null;
  }

  #laterOn(action: StoredAction, ids: ReadonlySet<string>): StoredAction | null {
    const since = this.#sql
      .exec<StoredAction>(
        `SELECT ${columns} FROM connection_actions
         WHERE connection_id = ?1 AND at >= ?2 AND undone = 0
           AND rowid > (SELECT rowid FROM connection_actions WHERE id = ?3)
         ORDER BY at DESC, rowid DESC`,
        action.connection_id,
        action.at,
        action.id,
      )
      .toArray();
    const isOnThem = ({ change }: Change) =>
      idsChangedBy(change).some((id) => ids.has(id)) ||
      ("parentId" in (change.value ?? {}) &&
        ids.has((change.value as { parentId: string }).parentId));
    return since.find(({ id }) => this.#reversalOf(id).changes.some(isOnThem)) ?? null;
  }

  #who(memberId: string, does: "is" | "has"): string {
    if (this.#as.readBy === "member" && memberId === this.#as.memberId) {
      return does === "is" ? "You are" : "You have";
    }
    return `${this.#view().nameOf(memberId) || "Someone"} ${does}`;
  }
}

class OnlyForNow extends Refusal {}

const changedSince = "It has changed since, so it stays.";

type Kept = Extract<Row["row"], { case: "item" | "line" | "occurrence" | "tick" }>;

type Touched = Map<string, Kept>;

class Making implements Doing {
  readonly #read: () => MemberView;
  readonly #apply: (changes: readonly ChangeValue[]) => void;
  readonly #before: Touched = new Map();
  readonly #seen = new Set<string>();
  #changes: ChangeValue[] = [];
  #view: MemberView | null = null;

  constructor(read: () => MemberView, apply: (changes: readonly ChangeValue[]) => void) {
    this.#read = read;
    this.#apply = apply;
  }

  get view(): MemberView {
    this.#view ??= this.#read();
    return this.#view;
  }

  get ids(): string[] {
    return [...new Set(this.#changes.flatMap(idsChangedBy))];
  }

  make(changes: readonly ChangeValue[]): void {
    if (changes.length === 0) return;
    const { view } = this;
    for (const key of new Set(changes.flatMap(keysOf))) {
      if (this.#seen.has(key)) continue;
      this.#seen.add(key);
      const row = rowAt(view, key);
      if (row) this.#before.set(key, row);
    }
    this.#apply(changes);
    this.#changes.push(...changes);
    this.#view = null;
  }

  forget(): void {
    this.#changes = [];
    this.#view = null;
  }

  reversal(about: readonly string[]): ActionReversal | null {
    const after = touched(this.view, this.#changes);
    const isSo = [...this.#seen].every((key) => isSame(this.#before.get(key), after.get(key)));
    if (isSo) return null;
    const rows = (kept: Touched) => [...kept.values()].map((row) => ({ row }));
    return create(ActionReversalSchema, {
      changes: this.#changes.map((change) => ({ change })),
      before: rows(this.#before),
      after: rows(after),
      about: [...about],
    });
  }
}

const dated = " ";

function isThing(key: string): boolean {
  return !key.includes(dated);
}

type OnDate = Pick<Occurrence, "itemId" | "occurrence">;

function keyOfDated(kind: "occurrence" | "tick", { itemId, occurrence }: OnDate): string {
  return [kind, itemId, occurrence].join(dated);
}

function keysOf(change: ChangeValue): string[] {
  switch (change.case) {
    case "itemTick":
    case "itemUntick": {
      const { itemId, occurrence } = change.value;
      return [itemId, keyOfDated("tick", { itemId, occurrence })];
    }
    case "occurrenceSet": {
      const { itemId, occurrence } = change.value;
      return [itemId, keyOfDated("occurrence", { itemId, occurrence })];
    }
    case "itemCreate": {
      const { itemId, seriesId, occurrence } = change.value;
      return seriesId === ""
        ? [itemId]
        : [itemId, seriesId, keyOfDated("occurrence", { itemId: seriesId, occurrence })];
    }
    default:
      return idsChangedBy(change);
  }
}

function rowAt(view: MemberView, key: string): Kept | null {
  const [kind = "", itemId = "", occurrence] = key.split(dated);
  if (isThing(key)) {
    const item = view.item(key);
    if (item) return { case: "item", value: item };
    const line = view.line(key);
    return line ? { case: "line", value: line } : null;
  }
  const isIt = (row: Occurrence | Tick) => row.occurrence === occurrence;
  if (kind === "tick") {
    const tick = view.ticksOf(itemId).find(isIt);
    return tick ? { case: "tick", value: tick } : null;
  }
  const changed = view.changedDatesOf(itemId).find(isIt);
  return changed ? { case: "occurrence", value: changed } : null;
}

function touched(view: MemberView, changes: readonly ChangeValue[]): Touched {
  const found: Touched = new Map();
  for (const key of new Set(changes.flatMap(keysOf))) {
    const row = rowAt(view, key);
    if (row) found.set(key, row);
  }
  for (const { case: kind, value } of changes) {
    if (kind !== "itemSetWhen" && kind !== "itemSetRepeat") continue;
    for (const date of view.changedDatesOf(value.itemId)) {
      found.set(keyOfDated("occurrence", date), { case: "occurrence", value: date });
    }
  }
  return found;
}

function touchedIn(rows: readonly Row[]): Touched {
  const found: Touched = new Map();
  for (const { row } of rows) {
    if (row.case === "item" || row.case === "line") found.set(row.value.id, row);
    if (row.case !== "tick" && row.case !== "occurrence") continue;
    found.set(keyOfDated(row.case, row.value), row);
  }
  return found;
}

function thingsIn(rows: Touched): Things {
  const item = new Map<string, Item>();
  const line = new Map<string, Line>();
  const occurrence = new Map<string, Occurrence>();
  for (const [key, row] of rows) {
    if (row.case === "item") item.set(key, row.value);
    if (row.case === "line") line.set(key, row.value);
    if (row.case === "occurrence") occurrence.set(key, row.value);
  }
  return { item, line, occurrence, debtStatement: new Map() };
}

function isAsLeft(was: Touched, left: Touched, now: Touched, view: MemberView): boolean {
  for (const key of new Set([...was.keys(), ...left.keys(), ...now.keys()])) {
    if (!isThing(key)) {
      const [ticked, is] = [left.get(key), now.get(key)];
      if ((ticked ?? is)?.case === "tick" && !isSame(ticked, is)) return false;
      continue;
    }
    if (was.has(key)) {
      if (left.has(key) && !now.has(key)) return false;
      continue;
    }
    const [made, is] = [left.get(key), now.get(key)];
    if (made?.case !== is?.case) return false;
    if (made?.case === "line" && is?.case === "line") {
      if (made.value.parentId !== is.value.parentId || made.value.kind !== is.value.kind)
        return false;
    }
    if (made?.case !== "item" || is?.case !== "item") continue;
    const holdsOnlyWhatWasMade = view.idsInside(key).every((id) => left.has(id) && !was.has(id));
    const hasOnlyItsTicks = view.ticksOf(key).every((tick) => {
      return left.has(keyOfDated("tick", tick));
    });
    const holdsOnlyItsDates = view.changedDatesOf(key).every((date) => {
      return left.has(keyOfDated("occurrence", date));
    });
    if (!holdsOnlyWhatWasMade || !hasOnlyItsTicks || !holdsOnlyItsDates) return false;
    if (!hasSameValues(made.value, is.value)) return false;
  }
  return true;
}

function hasSameValues(one: Item, other: Item): boolean {
  const valuesOf = ({ parentId, task, icon, repeat, repeatFrom, when }: Item) => [
    ...[parentId, task, icon, repeat, repeatFrom],
    ...datesOf(when),
  ];
  const others = valuesOf(other);
  return valuesOf(one).every((value, index) => value === others[index]);
}

function datesOf(when: WhenValue | undefined): string[] {
  return [when?.starts ?? "", when?.ends ?? "", when?.timeZone ?? ""];
}

function isSame(one: Kept | undefined, other: Kept | undefined): boolean {
  if (!one || !other) return one === other;
  return equals(RowSchema, create(RowSchema, { row: one }), create(RowSchema, { row: other }));
}

function shown({ id, at, what, undone }: StoredAction): Action {
  return { id, at, what, undone: undone !== 0 };
}
