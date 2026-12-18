import {
  type BudgetKindName,
  budgetRepeatProblem,
  type EventTime,
  eventTimeFields,
  formatRepeat,
  isId,
  isIsoDate,
  isTimeOfDay,
  itemDescriptionProblem,
  itemPageId,
  itemPositionProblem,
  itemTitleProblem,
  noteTitleProblem,
  orderBetween,
  parseRepeat,
  type RepeatFrom as RepeatFromName,
} from "@foyer/shared";
import {
  type ItemCreate,
  type ItemDelete,
  ItemKind,
  type ItemMove,
  type ItemSetKind,
  type ItemSetPosition,
  type ItemSetRepeat,
  RepeatFrom,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type BudgetFields, budgetFieldsIn, budgetRefusals } from "./budget";
import { dayPagesHolding, settleCalendarStickers } from "./calendar-stickers";
import { type Applied, isLater, type Setter } from "./changes";
import {
  calendarTimeZone,
  eventNeedsCalendar,
  eventsCanMoveTo,
  eventTimeIn,
  holdsOccurrence,
  occurrenceMovesWithSeries,
  redateEvents,
} from "./events";
import { type MovedUp, type Placer, stickMovedUp } from "./moved-up";
import {
  type Buried,
  bury,
  idsByKind,
  inJson,
  joinPageSpace,
  nextSeq,
  nextSeqs,
  type RowKey,
} from "./rows";
import { canSee, spaceKindOf } from "./spaces";
import { buryGroups, textOnPagesOf } from "./text";

const badDate = "A task's date must be a day, as in “2026-11-17”.";
const badTime = "A task's time must be hours and minutes, as in “19:00”.";

const taskHasNoDescription = "A task has no description: its words are lines of its document.";

/** What an item is, as the household stores it. */
export type ItemKindName = "task" | "event" | "note" | "budget";

/** Creates an item in a space the member sees, with a trimmed title that isn't too long, or blank
 *  but on a note. A task's date is a day or empty, and a note has none. An event needs a time and a
 *  space with a Google calendar; a budget item, the Budget space and `budgetFieldsIn`'s fields. */
export function createItem(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  item: ItemCreate,
  positionAtTop?: string,
): Applied {
  if (!isId(item.itemId)) return { refused: "An item's id must be a UUID version 7." };
  const kind = itemKinds[item.kind];
  if (!kind) return { refused: "An item must be a task, an event, a note or a budget item." };
  if (idWasUsed(sql, item.itemId)) return { refused: "An item with this id already exists." };
  if (!canSee(sql, memberId, item.spaceId)) return { refused: "There's no such space." };
  const inBudget = spaceKindOf(sql, item.spaceId) === "budget";
  if (inBudget && kind !== "budget") return { refused: budgetRefusals.onlyBudgetItems };
  if (!inBudget && kind === "budget") return { refused: budgetRefusals.onlyInBudget };
  const title = item.title.trim();
  const titleProblem = kind === "note" ? noteTitleProblem(title) : itemTitleProblem(title);
  const problem = titleProblem ?? itemDescriptionProblem(item.description);
  if (problem) return { refused: problem };
  if (kind === "task" && item.description !== "") return { refused: taskHasNoDescription };
  if (kind === "budget" && item.description !== "")
    return { refused: budgetRefusals.noDescription };
  const budget = kind === "budget" ? budgetFieldsIn(item) : null;
  if (budget && "problem" in budget) return { refused: budget.problem };
  const budgetFields = item.budgetKind || item.amount || item.paidByHand || item.repeat;
  if (kind !== "budget" && budgetFields) return { refused: budgetRefusals.onlyBudgetFields };
  const event = item.kind === ItemKind.EVENT;
  const time = event ? eventTimeIn(item) : null;
  if (time && "problem" in time) return { refused: time.problem };
  if (!event && (item.startsOn || item.endsOn || item.startsAt || item.endsAt)) {
    return { refused: "Only events have a time." };
  }
  if (event && item.date !== "") return { refused: eventDateIsSet };
  if (kind === "note" && item.date !== "") return { refused: noteHasNoDate };
  if (event && calendarTimeZone(sql, item.spaceId) === null) return { refused: eventNeedsCalendar };
  if (item.date !== "" && !isIsoDate(item.date)) return { refused: badDate };
  const placeProblem = positionAtTop === undefined ? null : itemPositionProblem(positionAtTop);
  if (placeProblem) return { refused: placeProblem };

  const seq = nextSeq(sql);
  insertItem(sql, {
    itemId: item.itemId,
    kind,
    spaceId: item.spaceId,
    title,
    description: item.description,
    date: item.date === "" ? null : item.date,
    time,
    createdBy: memberId,
    createdAt: setter.at,
    setter,
    seq,
    budget,
    ...(positionAtTop === undefined ? {} : { place: { parentId: null, position: positionAtTop } }),
  });
  return { seq, changed: [{ kind: "item", id: item.itemId }], unchanged: [] };
}

/** Adds an item to the household's storage, at the end of its space's list, as change `seq` made
 *  by `setter`, which every field it sets keeps. An event's date is the day it starts in its
 *  space's calendar's time zone, and an occurrence of a repeating event has its series' id. */
export function insertItem(
  sql: SqlStorage,
  item: {
    itemId: string;
    kind: ItemKindName;
    spaceId: string;
    title: string;
    description: string;
    date: string | null;
    time: EventTime | null;
    createdBy: string | null;
    createdAt: number;
    setter: Setter;
    seq: number;
    seriesId?: string | null;
    /** Where it goes in its space's list, in place of the end. */
    place?: { parentId: string | null; position: string };
    /** What makes it a budget item, for one. */
    budget?: BudgetFields | null;
  },
): void {
  const { at, changeId } = item.setter;
  const time = item.time ? eventTimeFields(item.time) : null;
  const [position = ""] = item.place
    ? [item.place.position]
    : positionsAtEnd(sql, item.spaceId, null, 1);
  const budget = item.budget ?? null;
  const budgetSet = budget ? [at, changeId] : [0, ""];
  sql.exec(
    `INSERT INTO items (id, kind, space_id, title, description, date, created_by, created_at, seq,
       space_at, space_change_id, title_at, title_change_id, description_at, description_change_id,
       date_at, date_change_id, starts_on, ends_on, starts_at, ends_at, time_at, time_change_id,
       series_id, position, position_at, position_change_id, parent_id, parent_at,
       parent_change_id, budget_kind, amount, paid_by_hand, repeat, repeat_from, budget_kind_at,
       budget_kind_change_id, amount_at, amount_change_id, paid_by_hand_at, paid_by_hand_change_id,
       repeat_at, repeat_change_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
       ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    item.itemId,
    item.kind,
    item.spaceId,
    item.title,
    item.description,
    item.date,
    item.createdBy,
    item.createdAt,
    item.seq,
    ...[at, changeId, at, changeId, at, changeId, at, changeId],
    time ? time.startsOn || null : null,
    time ? time.endsOn || null : null,
    time?.startsAt ?? null,
    time?.endsAt ?? null,
    time ? at : 0,
    time ? changeId : "",
    item.seriesId ?? null,
    position,
    at,
    changeId,
    item.place?.parentId ?? null,
    item.place ? at : 0,
    item.place ? changeId : "",
    budget?.kind ?? null,
    budget?.amount ?? null,
    budget?.paidByHand ? 1 : 0,
    budget?.repeat ?? null,
    budget ? "schedule" : null,
    ...budgetSet,
    ...budgetSet,
    ...budgetSet,
    ...budgetSet,
  );
  if (time) redateEvents(sql, [item.itemId], item.setter, item.seq);
}

/** Positions for `count` items put at the end of a space's list, at its top or under `parentId`,
 *  in order, after every item and line there but the items in `except`. */
export function positionsAtEnd(
  sql: SqlStorage,
  spaceId: string,
  parentId: string | null,
  count: number,
  except: readonly string[] = [],
): string[] {
  const { last } = sql
    .exec<{ last: string | null }>(
      `SELECT max(position) AS last FROM (
         SELECT position FROM items
         WHERE space_id = ? AND parent_id IS ? AND position != '' AND id NOT IN ${inJson}
         UNION ALL SELECT position FROM list_lines WHERE space_id = ? AND parent_id IS ?)`,
      spaceId,
      parentId,
      JSON.stringify(except),
      spaceId,
      parentId,
    )
    .one();
  const positions: string[] = [];
  let previous = last !== null && itemPositionProblem(last) === null ? last : null;
  for (let made = 0; made < count; made++) {
    previous = orderBetween(previous, null);
    positions.push(previous);
  }
  return positions;
}

/** Puts items at the end of the list they're in now, in order, as change `seq` made by `setter`,
 *  except any whose position a later change set. */
export function putAtEnd(
  sql: SqlStorage,
  itemIds: readonly string[],
  setter: Setter,
  seq: number,
): void {
  const ids = JSON.stringify(itemIds);
  const items = sql
    .exec<{ id: string; space_id: string; parent_id: string | null } & PositionSet>(
      `SELECT id, space_id, parent_id, position_at, position_change_id FROM items
       WHERE id IN ${inJson}`,
      ids,
    )
    .toArray()
    .filter((item) => isLater(setter, { at: item.position_at, changeId: item.position_change_id }))
    .sort((a, b) => itemIds.indexOf(a.id) - itemIds.indexOf(b.id));
  const lists = new Map<string, typeof items>();
  for (const item of items) {
    const list = `${item.space_id} ${item.parent_id ?? ""}`;
    lists.set(list, [...(lists.get(list) ?? []), item]);
  }
  for (const listed of lists.values()) {
    const [first] = listed;
    if (!first) continue;
    const moving = listed.map(({ id }) => id);
    const positions = positionsAtEnd(sql, first.space_id, first.parent_id, moving.length, moving);
    listed.forEach(({ id }, index) => {
      sql.exec(
        `UPDATE items SET position = ?, position_at = ?, position_change_id = ?, seq = ?
         WHERE id = ?`,
        positions[index] ?? "",
        setter.at,
        setter.changeId,
        seq,
        id,
      );
    });
  }
}

type PositionSet = { position_at: number; position_change_id: string };

/** Moves an item the member sees within its list, to a position that sorts it among the items
 *  beside it, unless a later change to its position won. Moving a deleted item has no effect. */
export function setItemPosition(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: ItemSetPosition,
): Applied {
  const problem = itemPositionProblem(change.position);
  if (problem) return { refused: problem };
  const found = itemFor(sql, memberId, change.itemId);
  if (!("item" in found)) return found.applied;

  const key: RowKey = { kind: "item", id: change.itemId };
  const last = { at: found.item.position_at, changeId: found.item.position_change_id };
  if (!isLater(setter, last)) return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE items SET position = ?, position_at = ?, position_change_id = ?, seq = ?
     WHERE id = ?`,
    change.position,
    setter.at,
    setter.changeId,
    seq,
    change.itemId,
  );
  return { seq, changed: [key], unchanged: [] };
}

const eventDateIsSet = "An event's date is the day it starts, which the household sets.";

const noteHasNoDate = "A note has no date.";

const itemKinds: Partial<Record<ItemKind, ItemKindName>> = {
  [ItemKind.TASK]: "task",
  [ItemKind.EVENT]: "event",
  [ItemKind.NOTE]: "note",
  [ItemKind.BUDGET]: "budget",
};

/** An item that exists, with the space it lives in and the item it's under, or null. */
export function findItem(
  sql: SqlStorage,
  itemId: string,
): { kind: ItemKindName; spaceId: string; parentId: string | null } | null {
  const [item] = sql
    .exec<{ kind: ItemKindName; space_id: string; parent_id: string | null }>(
      "SELECT kind, space_id, parent_id FROM items WHERE id = ?",
      itemId,
    )
    .toArray();
  return item ? { kind: item.kind, spaceId: item.space_id, parentId: item.parent_id } : null;
}

/** The ids of the items under an item, at any depth. */
export function itemsUnder(sql: SqlStorage, itemId: string): string[] {
  return sql
    .exec<{ id: string }>(
      `WITH RECURSIVE under (id) AS (
         SELECT id FROM items WHERE parent_id = ?
         UNION SELECT items.id FROM items JOIN under ON items.parent_id = under.id
       )
       SELECT id FROM under`,
      itemId,
    )
    .toArray()
    .map(({ id }) => id);
}

function holdsLines(sql: SqlStorage, itemId: string): boolean {
  return sql.exec("SELECT 1 FROM list_lines WHERE parent_id = ?", itemId).toArray().length > 0;
}

/** Whether an item or a list line has, or had, this id. */
export function idWasUsed(sql: SqlStorage, id: string): boolean {
  return (
    sql
      .exec(
        `SELECT 1 FROM items WHERE id = ? UNION ALL SELECT 1 FROM list_lines WHERE id = ?
         UNION ALL SELECT 1 FROM tombstones WHERE kind IN ('item', 'list_line') AND id = ?`,
        id,
        id,
        id,
      )
      .toArray().length > 0
  );
}

type ItemRow = {
  kind: ItemKindName;
  space_id: string;
  space_kind: string;
  owner_id: string | null;
  parent_id: string | null;
  parent_at: number;
  parent_change_id: string;
  date: string | null;
  time: string | null;
  repeat: string | null;
  repeat_at: number;
  repeat_change_id: string;
  space_at: number;
  space_change_id: string;
  title_at: number;
  title_change_id: string;
  description_at: number;
  description_change_id: string;
  date_at: number;
  date_change_id: string;
  time_at: number;
  time_change_id: string;
  budget_kind: BudgetKindName | null;
  budget_kind_at: number;
  budget_kind_change_id: string;
  amount_at: number;
  amount_change_id: string;
  paid_by_hand: number;
  paid_by_hand_at: number;
  paid_by_hand_change_id: string;
} & PositionSet;

type Field = "title" | "description" | "date" | "time";

/** Changes an item's title, description, date or time, unless a later change to it won, refusing
 *  values `checkField` refuses and a blank title but on a note. Only a dated task can have a time,
 *  and clearing its date clears its time. Changing a deleted item has no effect. */
export function setItemField(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  itemId: string,
  field: Field,
  value: string,
): Applied {
  const checked = checkField(field, value);
  if ("refused" in checked) return checked;
  const found = itemFor(sql, memberId, itemId);
  if (!("item" in found)) return found.applied;
  const untitled =
    field === "title" && found.item.kind !== "note" && itemTitleProblem(value.trim());
  if (untitled) return { refused: untitled };
  if (field === "description" && found.item.kind === "task" && value !== "") {
    return { refused: taskHasNoDescription };
  }
  if (field === "description" && found.item.kind === "budget" && value !== "") {
    return { refused: budgetRefusals.noDescription };
  }
  if (field === "date" && found.item.kind === "event") return { refused: eventDateIsSet };
  if (field === "date" && found.item.kind === "note") return { refused: noteHasNoDate };
  if (field === "date" && found.item.budget_kind === "budget") {
    return { refused: budgetRefusals.budgetHasNoDate };
  }
  if (field === "time" && found.item.kind !== "task") {
    return { refused: "Only tasks have a time of day." };
  }

  const key: RowKey = { kind: "item", id: itemId };
  const last = { at: found.item[`${field}_at`], changeId: found.item[`${field}_change_id`] };
  if (!isLater(setter, last)) return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  if (field === "date" && checked.value === null && found.item.kind === "budget") {
    return { refused: budgetRefusals.alwaysDue };
  }
  if (field === "date" && checked.value === null && found.item.repeat !== null) {
    return { refused: "A repeating task always has a date. Stop it repeating first." };
  }
  if (field === "time" && checked.value !== null && found.item.date === null) {
    return { refused: "A task needs a date to have a time." };
  }
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE items SET ${field} = ?, ${field}_at = ?, ${field}_change_id = ?, seq = ? WHERE id = ?`,
    checked.value,
    setter.at,
    setter.changeId,
    seq,
    itemId,
  );
  if (field === "date" && checked.value === null && found.item.time !== null) {
    clearTime(sql, itemId, setter, { at: found.item.time_at, changeId: found.item.time_change_id });
  }
  return { seq, changed: [key], unchanged: [] };
}

function clearTime(sql: SqlStorage, itemId: string, setter: Setter, last: Setter): void {
  const by = isLater(setter, last) ? setter : last;
  sql.exec(
    "UPDATE items SET time = NULL, time_at = ?, time_change_id = ? WHERE id = ?",
    by.at,
    by.changeId,
    itemId,
  );
}

const repeatFromNames: Partial<Record<RepeatFrom, RepeatFromName>> = {
  [RepeatFrom.SCHEDULE]: "schedule",
  [RepeatFrom.COMPLETION]: "completion",
};

/** Sets the rule a task repeats by, as `formatRepeat` writes it, and where its next date comes
 *  from, or stops it repeating when the rule is empty, unless a later change to its rule won. A
 *  task needs a date to repeat. Changing a deleted item has no effect. */
export function setItemRepeat(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: ItemSetRepeat,
): Applied {
  let repeat: { rule: string; from: RepeatFromName } | null = null;
  if (change.repeat !== "") {
    const rule = parseRepeat(change.repeat);
    if (!rule) return { refused: "Foyer can't repeat a task by this rule." };
    const from = repeatFromNames[change.repeatFrom];
    if (!from) return { refused: "A repeating task must say where its next date comes from." };
    repeat = { rule: formatRepeat(rule), from };
  }
  const found = itemFor(sql, memberId, change.itemId);
  if (!("item" in found)) return found.applied;
  const { item } = found;
  if (item.kind !== "task" && item.kind !== "budget") return { refused: "Only tasks can repeat." };
  if (item.kind === "budget" && item.budget_kind !== null) {
    if (!repeat) return { refused: budgetRefusals.alwaysRepeats };
    if (repeat.from !== "schedule") return { refused: budgetRefusals.followsSchedule };
    const problem = budgetRepeatProblem(item.budget_kind, repeat.rule);
    if (problem) return { refused: problem };
  }

  const key: RowKey = { kind: "item", id: change.itemId };
  const last = { at: item.repeat_at, changeId: item.repeat_change_id };
  if (!isLater(setter, last)) return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  if (repeat && item.date === null && item.kind === "task") {
    return { refused: "A task needs a date to repeat." };
  }
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE items SET repeat = ?, repeat_from = ?, repeat_at = ?, repeat_change_id = ?, seq = ?
     WHERE id = ?`,
    repeat?.rule ?? null,
    repeat?.from ?? null,
    setter.at,
    setter.changeId,
    seq,
    change.itemId,
  );
  return { seq, changed: [key], unchanged: [] };
}

/** Turns a task the member sees into a note, which has no date, or an event, which has a time and
 *  needs a space with a Google calendar, clearing what the new kind can't keep and changing its
 *  stickers' kind. Refused on any other item. Turning a deleted item has no effect. */
export function setItemKind(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: ItemSetKind,
): Applied {
  const kind = change.kind === ItemKind.TASK ? undefined : itemKinds[change.kind];
  if (!kind || kind === "budget") {
    return { refused: "A task can only be turned into a note or an event." };
  }
  const hasTime = change.startsOn || change.endsOn || change.startsAt || change.endsAt;
  const time = kind === "event" ? eventTimeIn(change) : null;
  if (time && "problem" in time) return { refused: time.problem };
  if (kind === "note" && hasTime) return { refused: "Only events have a time." };
  const found = itemFor(sql, memberId, change.itemId);
  if (!("item" in found)) return found.applied;
  if (found.item.kind !== "task")
    return { refused: "Only a task can be turned into another kind." };
  if (kind === "event" && calendarTimeZone(sql, found.item.space_id) === null) {
    return { refused: eventNeedsCalendar };
  }
  if (kind === "note" && holdsLines(sql, change.itemId)) {
    return { refused: "A task's lines must be put on its page before it becomes a note." };
  }

  const seq = nextSeq(sql);
  const { at, changeId } = setter;
  const happens = time ? eventTimeFields(time) : null;
  sql.exec(
    `UPDATE items SET kind = ?, starts_on = ?, ends_on = ?, starts_at = ?, ends_at = ?,
       time = NULL, time_at = ?, time_change_id = ?, repeat = NULL, repeat_from = NULL,
       repeat_at = ?, repeat_change_id = ?, seq = ?
     WHERE id = ?`,
    kind,
    happens?.startsOn || null,
    happens?.endsOn || null,
    happens?.startsAt ?? null,
    happens?.endsAt ?? null,
    ...[at, changeId, at, changeId],
    seq,
    change.itemId,
  );
  if (happens) {
    redateEvents(sql, [change.itemId], setter, seq);
  } else {
    sql.exec(
      "UPDATE items SET date = NULL, date_at = ?, date_change_id = ? WHERE id = ?",
      at,
      changeId,
      change.itemId,
    );
  }
  const stickers = sql
    .exec<{ id: string }>(
      "UPDATE stickers SET kind = ?, seq = ? WHERE item_id = ? RETURNING id",
      kind,
      seq,
      change.itemId,
    )
    .toArray()
    .map(({ id }): RowKey => ({ kind: "sticker", id }));
  return { seq, changed: [{ kind: "item", id: change.itemId }, ...stickers], unchanged: [] };
}

/** Moves an item at the top of its space to another space the member sees, at the end of its list,
 *  unless a later move won, with everything under it. An item under another moves with it, so it's
 *  refused. Moving a deleted item has no effect. */
export function moveItem(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  move: ItemMove,
): Applied {
  const found = itemFor(sql, memberId, move.itemId);
  if (!("item" in found)) return found.applied;
  if (!canSee(sql, memberId, move.spaceId)) return { refused: "There's no such space." };
  const crossesBudget =
    found.item.space_kind === "budget" || spaceKindOf(sql, move.spaceId) === "budget";
  if (found.item.space_id !== move.spaceId && crossesBudget) {
    return { refused: budgetRefusals.movesNowhere };
  }
  if (found.item.parent_id !== null) {
    return { refused: "An item under another moves with it. Take it out first." };
  }
  const moving = [move.itemId, ...itemsUnder(sql, move.itemId)];
  if (found.item.space_id !== move.spaceId && holdsOccurrence(sql, moving)) {
    return { refused: occurrenceMovesWithSeries };
  }
  if (!eventsCanMoveTo(sql, moving, move.spaceId)) return { refused: eventNeedsCalendar };

  const key: RowKey = { kind: "item", id: move.itemId };
  const last = { at: found.item.space_at, changeId: found.item.space_change_id };
  if (!isLater(setter, last)) return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  const seq = nextSeq(sql);
  const moved = moveIntoSpace(sql, move.itemId, found.item.owner_id, move.spaceId, setter, seq);
  if (found.item.space_id !== move.spaceId) putAtEnd(sql, [move.itemId], setter, seq);
  return { seq, changed: moved, unchanged: [] };
}

/** Moves an item into another space for the household itself, as when it moved in Google Calendar,
 *  to the end of its list, taking it out of its parent first, unless a later move or change to its
 *  parent won. Returns the rows it changed, or null when a later change won. */
export function moveItemForHousehold(
  sql: SqlStorage,
  itemId: string,
  spaceId: string,
  setter: Setter,
): RowKey[] | null {
  const [item] = sql
    .exec<
      Pick<
        ItemRow,
        | "space_id"
        | "owner_id"
        | "parent_id"
        | "parent_at"
        | "parent_change_id"
        | "space_at"
        | "space_change_id"
      >
    >(
      `SELECT items.space_id, spaces.owner_id, items.parent_id, items.parent_at,
         items.parent_change_id, items.space_at, items.space_change_id
       FROM items JOIN spaces ON spaces.id = items.space_id WHERE items.id = ?`,
      itemId,
    )
    .toArray();
  if (!item || item.space_id === spaceId) return [];
  const lastSpace = { at: item.space_at, changeId: item.space_change_id };
  const lastParent = { at: item.parent_at, changeId: item.parent_change_id };
  if (!isLater(setter, lastSpace) || (item.parent_id !== null && !isLater(setter, lastParent))) {
    return null;
  }
  const seq = nextSeq(sql);
  const peeled = item.parent_id === null ? [] : takeOut(sql, itemId, item.parent_id, setter, seq);
  const moved = moveIntoSpace(sql, itemId, item.owner_id, spaceId, setter, seq);
  putAtEnd(sql, [itemId], setter, seq);
  return [...peeled, ...moved];
}

function takeOut(
  sql: SqlStorage,
  itemId: string,
  parentId: string,
  setter: Setter,
  seq: number,
): RowKey[] {
  sql.exec(
    "UPDATE items SET parent_id = NULL, parent_at = ?, parent_change_id = ?, seq = ? WHERE id = ?",
    setter.at,
    setter.changeId,
    seq,
    itemId,
  );
  const stickers = sql
    .exec<{ id: string; owner_id: string | null }>(
      `SELECT stickers.id, spaces.owner_id FROM stickers
       JOIN pages ON pages.id = stickers.page_id ${joinPageSpace}
       WHERE stickers.item_id = ? AND stickers.page_id = ?`,
      itemId,
      itemPageId(parentId),
    )
    .toArray();
  for (const sticker of stickers) {
    sql.exec("DELETE FROM stickers WHERE id = ?", sticker.id);
    sql.exec(
      "INSERT INTO tombstones (kind, id, visible_to, seq) VALUES ('sticker', ?, ?, ?)",
      sticker.id,
      sticker.owner_id,
      seq,
    );
  }
  return stickers.map(({ id }): RowKey => ({ kind: "sticker", id }));
}

/** Moves an item and everything under it into a space, with their completions, body pages and
 *  what's on them, as change `seq` made by `setter`, dating events by the space's calendar. Members
 *  who can't see the space are told to drop them, and those who see them again receive them. */
export function moveIntoSpace(
  sql: SqlStorage,
  itemId: string,
  ownerBefore: string | null,
  spaceId: string,
  setter: Setter,
  seq: number,
): RowKey[] {
  const [space] = sql
    .exec<{ owner_id: string | null }>("SELECT owner_id FROM spaces WHERE id = ?", spaceId)
    .toArray();
  const ownerAfter = space?.owner_id ?? null;
  const items = [itemId, ...itemsUnder(sql, itemId)];
  const ids = JSON.stringify(items);
  sql.exec(
    `UPDATE items SET space_id = ?, space_at = ?, space_change_id = ?, seq = ?
     WHERE id IN ${inJson}`,
    spaceId,
    setter.at,
    setter.changeId,
    seq,
    ids,
  );
  sql.exec(`UPDATE completions SET seq = ? WHERE item_id IN ${inJson}`, seq, ids);
  sql.exec(
    `UPDATE list_lines SET space_id = ?, seq = ? WHERE parent_id IN ${inJson}`,
    spaceId,
    seq,
    ids,
  );
  sql.exec(`UPDATE pages SET seq = ? WHERE item_id IN ${inJson}`, seq, ids);
  sql.exec(`UPDATE stickers SET seq = ? WHERE page_id IN ${theirPages}`, seq, ids);
  sql.exec(`UPDATE text_groups SET seq = ? WHERE page_id IN ${theirPages}`, seq, ids);
  sql.exec(
    `UPDATE text_blocks SET seq = ?
     WHERE group_id IN (SELECT id FROM text_groups WHERE page_id IN ${theirPages})`,
    seq,
    ids,
  );
  redateEvents(sql, items, setter, seq);

  const losing =
    ownerAfter === null || ownerBefore === ownerAfter
      ? []
      : ownerBefore === null
        ? sql
            .exec<{ id: string }>("SELECT id FROM members WHERE id != ?", ownerAfter)
            .toArray()
            .map(({ id }) => id)
        : [ownerBefore];
  const moved = [...items.map((id): RowKey => ({ kind: "item", id })), ...carriedBy(sql, items)];
  for (const [kind, ofKind] of idsByKind(moved)) {
    const rows = JSON.stringify(ofKind);
    if (ownerAfter === null) {
      sql.exec(`DELETE FROM hidden_rows WHERE kind = ? AND id IN ${inJson}`, kind, rows);
    } else {
      sql.exec(
        `DELETE FROM hidden_rows WHERE kind = ? AND id IN ${inJson} AND member_id = ?`,
        kind,
        rows,
        ownerAfter,
      );
    }
    for (const member of losing) {
      sql.exec(
        `INSERT INTO hidden_rows (kind, id, member_id, seq)
         SELECT ?, value, ?, ? FROM json_each(?) WHERE true
         ON CONFLICT (kind, id, member_id) DO UPDATE SET seq = excluded.seq`,
        kind,
        member,
        seq,
        rows,
      );
    }
  }
  return moved;
}

const theirPages = `(SELECT id FROM pages WHERE item_id IN ${inJson})`;

/** Deletes an item, its stickers, completions, statements, lines and pages with what's on them,
 *  leaving tombstones for the members who saw them. Items still under it move up, with stickers
 *  placed on their new page at the household's time `now`. Deleting it again has no effect. */
export function deleteItem(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  remove: ItemDelete,
  now: number,
): Applied {
  const found = itemFor(sql, memberId, remove.itemId);
  if (!("item" in found)) return found.applied;
  return deleteFound(sql, remove.itemId, found.item, setter, { by: memberId, at: now });
}

/** Deletes an item as `deleteItem` does, for the household itself rather than a member, as when
 *  it was deleted in Google Calendar, and lays out again the day pages its stickers were on. Does
 *  nothing to an item that doesn't exist. */
export function deleteItemForHousehold(sql: SqlStorage, itemId: string, setter: Setter): RowKey[] {
  const [item] = sql
    .exec<Pick<ItemRow, "space_id" | "owner_id" | "parent_id">>(
      `SELECT items.space_id, spaces.owner_id, items.parent_id
       FROM items JOIN spaces ON spaces.id = items.space_id WHERE items.id = ?`,
      itemId,
    )
    .toArray();
  if (!item) return [];
  const dayPages = dayPagesHolding(sql, [itemId]);
  const applied = deleteFound(sql, itemId, item, setter, { by: null, at: setter.at });
  const changed = "changed" in applied ? applied.changed : [];
  return [...changed, ...settleCalendarStickers(sql, [], setter, null, dayPages)];
}

function deleteFound(
  sql: SqlStorage,
  itemId: string,
  item: Pick<ItemRow, "space_id" | "owner_id" | "parent_id">,
  setter: Setter,
  placer: Placer,
): Applied {
  const seq = nextSeq(sql);
  const children = sql
    .exec<MovedUp>(
      `SELECT id, kind, created_by FROM items WHERE parent_id = ? ORDER BY position, id`,
      itemId,
    )
    .toArray();
  if (children.length > 0) {
    sql.exec(
      `UPDATE items SET parent_id = ?, parent_at = ?, parent_change_id = ?, seq = ?
       WHERE id IN ${inJson}`,
      item.parent_id,
      setter.at,
      setter.changeId,
      seq,
      JSON.stringify(children.map(({ id }) => id)),
    );
    putAtEnd(
      sql,
      children.map(({ id }) => id),
      setter,
      seq,
    );
  }
  const [deleted = []] = deleteLeaves(sql, [{ itemId, owner: item.owner_id, seq }]);
  const to = { spaceId: item.space_id, parentId: item.parent_id };
  const changed: RowKey[] = [
    ...deleted,
    ...children.map(({ id }): RowKey => ({ kind: "item", id })),
    ...stickMovedUp(sql, children, to, placer, seq),
  ];
  return { seq, changed, unchanged: [] };
}

/** Deletes items in one go, each as its own change, as deleting each in turn would. Returns null,
 *  changing nothing, unless each is an item the member sees, not archived, and everything under it
 *  comes before it, as when a task is deleted with everything under it, deepest first. */
export function deleteItemsTogether(
  sql: SqlStorage,
  memberId: string,
  itemIds: readonly string[],
): Applied[] | null {
  if (new Set(itemIds).size !== itemIds.length) return null;
  const ids = JSON.stringify(itemIds);
  const found = new Map(
    sql
      .exec<{ id: string; owner_id: string | null; space_kind: string; archived: number }>(
        `SELECT items.id, spaces.owner_id, spaces.kind AS space_kind, spaces.archived
         FROM items JOIN spaces ON spaces.id = items.space_id WHERE items.id IN ${inJson}`,
        ids,
      )
      .toArray()
      .map((item) => [item.id, item]),
  );
  const deletable = itemIds.every((id) => {
    const item = found.get(id);
    return item && sees(memberId, item) && item.archived === 0;
  });
  if (!deletable) return null;
  const turnOf = new Map(itemIds.map((id, turn) => [id, turn]));
  const under = sql
    .exec<{ id: string; parent_id: string }>(
      `SELECT id, parent_id FROM items WHERE parent_id IN ${inJson}`,
      ids,
    )
    .toArray();
  const deletedFirst = ({ id, parent_id }: { id: string; parent_id: string }) =>
    (turnOf.get(id) ?? itemIds.length) < (turnOf.get(parent_id) ?? 0);
  if (!under.every(deletedFirst)) return null;

  const seqs = nextSeqs(sql, itemIds.length);
  const leaves = itemIds.map((itemId, turn) => ({
    itemId,
    owner: found.get(itemId)?.owner_id ?? null,
    seq: seqs[turn] ?? 0,
  }));
  return deleteLeaves(sql, leaves).map((changed, turn) => ({
    seq: seqs[turn] ?? 0,
    changed,
    unchanged: [],
  }));
}

/** Whether a member sees an item in a space of this kind and owner: every member sees a shared
 *  space and the Budget space, and only its owner any other. */
export function sees(
  memberId: string,
  space: { space_kind: string; owner_id: string | null },
): boolean {
  return (
    space.space_kind === "shared" || space.space_kind === "budget" || space.owner_id === memberId
  );
}

function deleteLeaves(
  sql: SqlStorage,
  leaves: readonly { itemId: string; owner: string | null; seq: number }[],
): RowKey[][] {
  const turnOf = new Map(leaves.map(({ itemId }, turn) => [itemId, turn]));
  const ids = JSON.stringify(leaves.map(({ itemId }) => itemId));
  const stickers = sql
    .exec<{
      id: string;
      item_id: string;
      page_item_id: string | null;
      owner_id: string | null;
    }>(
      `SELECT stickers.id, stickers.item_id, pages.item_id AS page_item_id, spaces.owner_id
       FROM stickers JOIN pages ON pages.id = stickers.page_id ${joinPageSpace}
       WHERE stickers.id IN (
         SELECT id FROM stickers WHERE item_id IN ${inJson}
         UNION SELECT id FROM stickers WHERE page_id IN ${theirPages})`,
      ids,
      ids,
    )
    .toArray();
  if (stickers.length > 0) {
    sql.exec(
      `DELETE FROM stickers WHERE id IN ${inJson}`,
      JSON.stringify(stickers.map(({ id }) => id)),
    );
  }
  const completions = sql
    .exec<{ id: string; item_id: string }>(
      `DELETE FROM completions WHERE item_id IN ${inJson} RETURNING id, item_id`,
      ids,
    )
    .toArray();
  const statements = sql
    .exec<{ id: string; item_id: string }>(
      `DELETE FROM debt_statements WHERE item_id IN ${inJson} RETURNING id, item_id`,
      ids,
    )
    .toArray();
  const lines = sql
    .exec<{ id: string; parent_id: string }>(
      `DELETE FROM list_lines WHERE parent_id IN ${inJson} RETURNING id, parent_id`,
      ids,
    )
    .toArray();
  const pages = deleteBodyPages(sql, leaves);
  sql.exec(`DELETE FROM last_ticks WHERE item_id IN ${inJson}`, ids);
  sql.exec(`DELETE FROM items WHERE id IN ${inJson}`, ids);

  const of = leaves.map(() => ({
    carried: [] as RowKey[],
    text: [] as RowKey[],
    stickers: [] as RowKey[],
  }));
  for (const { id, item_id } of completions) {
    of[turnOf.get(item_id) ?? 0]?.carried.push({ kind: "completion", id });
  }
  for (const { id, item_id } of statements) {
    of[turnOf.get(item_id) ?? 0]?.carried.push({ kind: "debt_statement", id });
  }
  for (const { id, parent_id } of lines) {
    of[turnOf.get(parent_id) ?? 0]?.carried.push({ kind: "list_line", id });
  }
  for (const { turn, page, text } of pages) {
    of[turn]?.carried.push(page);
    of[turn]?.text.push(...text);
  }
  const buried: Buried[] = [];
  for (const { id, item_id, page_item_id, owner_id } of stickers) {
    const firstToDeleteIt = Math.min(
      turnOf.get(item_id) ?? leaves.length,
      turnOf.get(page_item_id ?? "") ?? leaves.length,
    );
    of[firstToDeleteIt]?.stickers.push({ kind: "sticker", id });
    const seq = leaves[firstToDeleteIt]?.seq ?? 0;
    buried.push({ kind: "sticker", id, visibleTo: owner_id, seq });
  }
  const changed = leaves.map(({ itemId, owner, seq }, turn): RowKey[] => {
    const { carried = [], text = [], stickers = [] } = of[turn] ?? {};
    const item: RowKey = { kind: "item", id: itemId };
    for (const row of [item, ...carried]) buried.push({ ...row, visibleTo: owner, seq });
    return [item, ...carried, ...text, ...stickers];
  });
  bury(sql, buried);
  return changed;
}

function deleteBodyPages(
  sql: SqlStorage,
  leaves: readonly { itemId: string; owner: string | null; seq: number }[],
): { turn: number; page: RowKey; text: RowKey[] }[] {
  const turnOf = new Map(leaves.map(({ itemId }, turn) => [itemId, turn]));
  const pages = sql
    .exec<{ id: string; item_id: string }>(
      `SELECT id, item_id FROM pages WHERE item_id IN ${inJson} ORDER BY id`,
      JSON.stringify([...turnOf.keys()]),
    )
    .toArray();
  if (pages.length === 0) return [];
  const ids = JSON.stringify(pages.map(({ id }) => id));
  const groups = sql
    .exec<{ id: string; page_id: string }>(
      `SELECT id, page_id FROM text_groups WHERE page_id IN ${inJson}`,
      ids,
    )
    .toArray();
  const deleted = pages.map(({ id: pageId, item_id }) => {
    const turn = turnOf.get(item_id) ?? 0;
    const { owner = null, seq = 0 } = leaves[turn] ?? {};
    const onPage = groups.filter(({ page_id }) => page_id === pageId).map(({ id }) => id);
    return {
      turn,
      page: { kind: "page", id: pageId } as RowKey,
      text: buryGroups(sql, onPage, owner, seq),
    };
  });
  sql.exec(`DELETE FROM strokes WHERE page_id IN ${inJson}`, ids);
  sql.exec(`DELETE FROM pages WHERE id IN ${inJson}`, ids);
  return deleted;
}

function carriedBy(sql: SqlStorage, itemIds: readonly string[]): RowKey[] {
  const ids = JSON.stringify(itemIds);
  const keys = (kind: RowKey["kind"], query: string) =>
    sql
      .exec<{ id: string }>(query, ids)
      .toArray()
      .map(({ id }): RowKey => ({ kind, id }));
  return [
    ...keys("completion", `SELECT id FROM completions WHERE item_id IN ${inJson}`),
    ...keys("debt_statement", `SELECT id FROM debt_statements WHERE item_id IN ${inJson}`),
    ...keys("list_line", `SELECT id FROM list_lines WHERE parent_id IN ${inJson}`),
    ...keys("page", `SELECT id FROM pages WHERE item_id IN ${inJson}`),
    ...keys("sticker", `SELECT id FROM stickers WHERE page_id IN ${theirPages}`),
    ...textOnPagesOf(sql, itemIds),
  ];
}

function checkField(field: Field, value: string): { value: string | null } | { refused: string } {
  switch (field) {
    case "title": {
      const title = value.trim();
      const problem = noteTitleProblem(title);
      return problem ? { refused: problem } : { value: title };
    }
    case "description": {
      const problem = itemDescriptionProblem(value);
      return problem ? { refused: problem } : { value };
    }
    case "date":
      if (value === "") return { value: null };
      return isIsoDate(value) ? { value } : { refused: badDate };
    case "time":
      if (value === "") return { value: null };
      return isTimeOfDay(value) ? { value } : { refused: badTime };
  }
}

/** An item the member sees, or else what a change to it does: nothing for a deleted item, and a
 *  refusal for one that never existed or that the member doesn't see. */
export function itemFor(
  sql: SqlStorage,
  memberId: string,
  itemId: string,
): { item: ItemRow } | { applied: Applied } {
  const [item] = sql
    .exec<ItemRow>(
      `SELECT items.kind, items.space_id, spaces.owner_id, spaces.kind AS space_kind,
         items.parent_id, items.parent_at, items.parent_change_id, items.date, items.time,
         items.repeat, items.repeat_at, items.repeat_change_id,
         items.space_at, items.space_change_id,
         items.title_at, items.title_change_id, items.description_at, items.description_change_id,
         items.date_at, items.date_change_id, items.time_at, items.time_change_id,
         items.position_at, items.position_change_id, items.budget_kind, items.budget_kind_at,
         items.budget_kind_change_id, items.amount_at, items.amount_change_id,
         items.paid_by_hand, items.paid_by_hand_at, items.paid_by_hand_change_id
       FROM items JOIN spaces ON spaces.id = items.space_id WHERE items.id = ?`,
      itemId,
    )
    .toArray();
  if (item && sees(memberId, item)) return { item };
  const deleted =
    !item &&
    sql.exec("SELECT 1 FROM tombstones WHERE kind = 'item' AND id = ?", itemId).toArray().length >
      0;
  if (!deleted) return { applied: { refused: "There's no such item." } };
  const key: RowKey = { kind: "item", id: itemId };
  return { applied: { seq: nextSeq(sql), changed: [], unchanged: [key] } };
}
