import { datesOf, dayOf, hasTime, lastDayOf, parseRepeat } from "@foyer/shared/documents";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { first } from "../act";
import { type StoredItem, sees, setAtOf, storedItem, whenOf } from "../things";
import type { Whose } from "./calendar";
import type { Copies, Copy } from "./copies";
import {
  dateOf,
  type EventValues,
  endedBy,
  eventFor,
  isDateId,
  isSeries,
  startOf,
  whenInGoogle,
} from "./event";
import { whenBetween } from "./times";

/** Whether an item is one a member sees and that can be in their Foyer calendar, once it has a
 *  date. */
export function canBeIn(item: StoredItem | null, { memberId }: Whose): item is StoredItem {
  if (!item || item.deleted_at !== null || item.parent_id === null) return false;
  return item.space_kind !== SpaceKind.BUDGET && sees(memberId, item);
}

/** What an item is in a member's Foyer calendar, which has `copy` of it, or null when it isn't in
 *  it. What has a time goes in, and stays in on whole days once it loses it. A task from before the
 *  day they turned it on doesn't go in, nor does what was still to come in an archived space. */
export function eventWanted(
  sql: SqlStorage,
  item: StoredItem | null,
  whose: Whose,
  copy: Copy | null,
): EventValues | null {
  if (!canBeIn(item, whose)) return null;
  const when = whenOf(item);
  if (!when || (!copy && (!hasTime(when) || isOldTask(item, whose)))) return null;
  const values = eventFor(item, whose.timeZone, copy?.event);
  if (item.archived === 0) return values;
  const space = storedItem(sql, item.space_id);
  const archivedAt = (space && setAtOf(space).archived?.[0]) ?? whose.connectedAt;
  if (values.next) return null;
  if (values.repeat !== "") return endedBy(values, archivedAt);
  return startOf(values.when, whose.timeZone) > archivedAt ? null : values;
}

/** What one date of a series is in a member's Foyer calendar, which has `series` of it, or null when
 *  an item of its own is there in its place. */
export function dateWanted(
  sql: SqlStorage,
  item: StoredItem,
  series: EventValues,
  day: string,
  whose: Whose,
  copies: Copies,
): EventValues | null {
  const own = ownItemOn(sql, item.id, day);
  const ownCopy = own && copies.of(whose.memberId, own.id);
  const takesItsPlace = !ownCopy || isDateId(ownCopy.eventId);
  if (own && takesItsPlace && eventWanted(sql, own, whose, ownCopy)) return null;
  const changed = changedDate(sql, item.id, day);
  const regular = dateOf(series, day);
  if (changed?.skipped) return { ...regular, cancelled: true };
  const when = changed && whenOf(changed);
  return when ? { ...regular, when: whenInGoogle(when, whose.timeZone) } : regular;
}

/** The item that one date of a series is, or null when it isn't one of its own. */
export function ownItemOn(sql: SqlStorage, seriesId: string, day: string): StoredItem | null {
  const own = first<{ id: string }>(
    sql,
    "SELECT id FROM items WHERE series_id = ? AND occurrence = ? AND deleted_at IS NULL",
    seriesId,
    day,
  );
  return own && storedItem(sql, own.id);
}

/** How one date of a series was changed on its own, and when, or null when it never was. */
export function changedDate(sql: SqlStorage, itemId: string, day: string) {
  return first<{ starts: string; ends: string; time_zone: string; skipped: number; at: number }>(
    sql,
    `SELECT starts, ends, time_zone, skipped, at FROM occurrences
     WHERE item_id = ? AND occurrence = ?`,
    itemId,
    day,
  );
}

function isOldTask(item: StoredItem, { connectedAt, timeZone }: Whose): boolean {
  const when = whenOf(item);
  if (item.task === 0 || !when) return false;
  const turnedOn = dayOf(whenBetween(connectedAt, connectedAt, timeZone).starts);
  const rule = isSeries(item) && parseRepeat(item.repeat);
  if (!rule) return lastDayOf(when) < turnedOn;
  const first = dayOf(when.starts);
  return first < turnedOn && datesOf(rule, first, turnedOn).next().done === true;
}
