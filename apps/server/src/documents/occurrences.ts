import { isIsoDate, repeatsOn, type SeriesHistory, type SeriesItem } from "@foyer/shared/documents";
import type { OccurrenceSet } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { type Act, finds, first, insert, refuse, wins } from "./act";
import { itemFor, type StoredItem, whenColumns, whenIn, whenOf } from "./things";

/** Moves or skips one occurrence of something that repeats, or puts it back, unless a later change
 *  to it won. */
export function setOccurrence(act: Act, change: OccurrenceSet): void {
  const { occurrence, skipped } = change;
  const when = whenIn(change.when);
  if (when && skipped) refuse("One date is moved or skipped, not both.");
  const item = itemFor(act, change.itemId);
  if (!item) return;
  if (when || skipped) refuseNotOn(item, occurrence);
  if (hasOwnItem(act, item.id, occurrence)) refuse(ownAlready);
  const last = first<{ at: number; change_id: string }>(
    act.sql,
    "SELECT at, change_id FROM occurrences WHERE item_id = ? AND occurrence = ?",
    item.id,
    occurrence,
  );
  if (!wins(act, last ? { occurrence: [last.at, last.change_id] } : {}, "occurrence")) return;
  store(act, item.id, occurrence, { ...whenColumns(when), skipped: skipped ? 1 : 0 });
}

/** Skips an occurrence that a new item takes the place of, refusing one that can't have it. */
export function takeOccurrence(act: Act, seriesId: string, occurrence: string): void {
  const series = itemFor(act, seriesId);
  if (!series) refuse("What it's one date of is deleted. Bring that back first.");
  refuseNotOn(series, occurrence);
  if (hasOwnItem(act, series.id, occurrence)) refuse(ownAlready);
  store(act, series.id, occurrence, { ...whenColumns(null), skipped: 1 });
}

/** What the dates of an item depend on. */
export function seriesOf(item: StoredItem): SeriesItem {
  const { task, repeat, repeat_from } = item;
  return { task: task !== 0, when: whenOf(item) ?? undefined, repeat, repeatFrom: repeat_from };
}

/** What became of single dates of an item. */
export function historyOf(sql: SqlStorage, itemId: string): Required<SeriesHistory> {
  const changed = sql
    .exec<{ occurrence: string; starts: string; ends: string; time_zone: string; skipped: number }>(
      "SELECT occurrence, starts, ends, time_zone, skipped FROM occurrences WHERE item_id = ?",
      itemId,
    )
    .toArray()
    .map((stored) => ({
      occurrence: stored.occurrence,
      when: whenOf(stored) ?? undefined,
      skipped: stored.skipped !== 0,
    }));
  const ticked = sql
    .exec<{ occurrence: string }>("SELECT occurrence FROM ticks WHERE item_id = ?", itemId)
    .toArray()
    .map(({ occurrence }) => occurrence);
  return { changed, ticked };
}

const ownAlready = "That date is an item of its own.";

function refuseNotOn(item: StoredItem, occurrence: string): void {
  if (item.space_kind === SpaceKind.BUDGET) {
    refuse("A budget item's dates can't change one at a time.");
  }
  if (!isIsoDate(occurrence)) refuse("An occurrence is a day, as in “2026-12-22”.");
  if (!repeatsOn(seriesOf(item), occurrence)) refuse("It doesn't repeat on that day.");
}

function hasOwnItem(act: Act, seriesId: string, occurrence: string): boolean {
  return finds(
    act.sql,
    "SELECT 1 FROM items WHERE series_id = ? AND occurrence = ? AND deleted_at IS NULL",
    seriesId,
    occurrence,
  );
}

function store(
  act: Act,
  itemId: string,
  occurrence: string,
  values: Record<string, SqlStorageValue>,
): void {
  act.sql.exec("DELETE FROM occurrences WHERE item_id = ? AND occurrence = ?", itemId, occurrence);
  insert(act.sql, "occurrences", {
    item_id: itemId,
    occurrence,
    ...values,
    at: act.at,
    change_id: act.changeId,
    seq: act.seq,
  });
}
