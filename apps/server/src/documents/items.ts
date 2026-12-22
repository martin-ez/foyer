import {
  afterTick,
  beforeTick,
  currentOccurrence,
  formatRepeat,
  iconProblem,
  isId,
  isIsoDate,
  parseRepeat,
  repeatProblem,
  titleProblem,
  turnsIntoText,
  type WhenValue,
} from "@foyer/shared/documents";
import {
  type ItemCreate,
  type ItemSetIcon,
  type ItemSetRepeat,
  type ItemSetTask,
  type ItemSetTitle,
  type ItemSetWhen,
  type ItemTick,
  type ItemTurnIntoText,
  type ItemUntick,
  RepeatFrom,
  type When,
} from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { type Act, finds, first, insert, refuse, refuseFor, wins } from "./act";
import { addBudgetItem, refuseInBudget } from "./budget";
import { historyOf, seriesOf, takeOccurrence } from "./occurrences";
import { renameSpace } from "./spaces";
import {
  itemFor,
  markGone,
  parentFor,
  positionIn,
  refusals,
  refuseUsedId,
  type StoredItem,
  setAtOf,
  storedItem,
  turnItemIntoLine,
  whenColumns,
  whenIn,
  whenOf,
  write,
} from "./things";

/** Makes an item in a document, or a budget item at the top of the Budget. */
export function createItem(act: Act, change: ItemCreate): void {
  refuseUsedId(act, change.itemId);
  const parent = parentFor(act, change.parentId);
  const title = change.title.trim();
  const when = whenIn(change.when);
  const repeat = repeatIn(change.repeat);
  const repeatFrom = repeat === "" ? RepeatFrom.UNSPECIFIED : change.repeatFrom;
  refuseFor(titleProblem(title) ?? iconProblem(change.icon));

  const inBudget = parent.space_kind === SpaceKind.BUDGET;
  if (inBudget !== (change.budget !== undefined)) refuse(refusals.inBudget);
  if (!inBudget) refuseFor(repeatProblem(repeat, repeatFrom, when));
  if (inBudget && parent.parent_id !== null) refuse(refusals.inBudget);
  if (change.seriesId !== "") {
    if (repeat !== "") refuse(oneDate);
    takeOccurrence(act, change.seriesId, change.occurrence);
  } else if (change.occurrence !== "") {
    refuse("Only one date of something that repeats has an occurrence.");
  }
  const offTheRows = change.position === "" && when !== null && !inBudget;
  insert(act.sql, "items", {
    id: change.itemId,
    parent_id: parent.id,
    space_id: parent.space_id,
    position: offTheRows ? "" : positionIn(act.sql, parent.id, change.position),
    title,
    task: change.task ? 1 : 0,
    ...whenColumns(when),
    repeat,
    repeat_from: repeatFrom,
    series_id: change.seriesId,
    occurrence: change.occurrence,
    icon: change.icon,
    created_by: act.memberId,
    created_at: act.at,
    seq: act.seq,
  });
  if (change.budget) {
    const { kind, amount } = change.budget;
    addBudgetItem(act, change.itemId, kind, Number(amount));
  }
}

/** Changes an item's title, or a space's name. */
export function setTitle(act: Act, change: ItemSetTitle): void {
  const title = change.title.trim();
  const item = itemFor(act, change.itemId);
  if (!item) return;
  if (item.parent_id === null) {
    renameSpace(act, item, title);
  } else {
    refuseFor(titleProblem(title));
    setValue(act, item, "title", { title });
  }
}

/** Makes an item a task, or something that isn't one, keeping its ticks. */
export function setTask(act: Act, change: ItemSetTask): void {
  const item = notSpace(itemFor(act, change.itemId));
  if (!item) return;
  refuseInBudget(act, item, { task: change.task });
  setValue(act, item, "task", { task: change.task ? 1 : 0 });
}

/** Changes when an item is. One off the rows of its document that loses its date goes to their
 *  end. */
export function setWhen(act: Act, change: ItemSetWhen): void {
  const when = whenIn(change.when);
  const item = notSpace(itemFor(act, change.itemId));
  if (!item) return;
  if (!when && item.repeat !== "") refuse("Something that repeats needs a date.");
  refuseInBudget(act, item, { when });
  const offTheRows = !when && item.position === "" && item.parent_id !== null;
  setValue(act, item, "when", {
    ...whenColumns(when),
    ...(offTheRows ? { position: positionIn(act.sql, item.parent_id ?? "", "") } : {}),
  });
}

/** Changes how an item repeats, or stops it. */
export function setRepeat(act: Act, change: ItemSetRepeat): void {
  const item = notSpace(itemFor(act, change.itemId));
  if (!item) return;
  const repeat = repeatIn(change.repeat);
  const repeatFrom = repeat === "" ? RepeatFrom.UNSPECIFIED : change.repeatFrom;
  if (repeat !== "" && item.series_id !== "") refuse(oneDate);
  if (item.space_kind === SpaceKind.BUDGET) refuseInBudget(act, item, { repeat, repeatFrom });
  else refuseFor(repeatProblem(repeat, repeatFrom, whenOf(item)));
  setValue(act, item, "repeat", { repeat, repeat_from: repeatFrom });
}

/** Picks an item's icon, or goes back to none. */
export function setIcon(act: Act, change: ItemSetIcon): void {
  refuseFor(iconProblem(change.icon));
  const item = notSpace(itemFor(act, change.itemId));
  if (item) setValue(act, item, "icon", { icon: change.icon });
}

/** Ticks a task for an occurrence, unless it's ticked already or a later untick won, and moves a
 *  repeating one on if that's its current one, unless a later change to its date won. */
export function tick(act: Act, change: ItemTick): void {
  if (!isId(change.tickId)) refuse("A tick's id must be a UUID version 7.");
  refuseNotOccurrence(change.occurrence);
  const item = taskFor(act, change.itemId);
  if (!item) return;
  const repeats = item.repeat !== "";
  if (repeats && !(isIsoDate(change.occurrence) && isIsoDate(change.today))) {
    refuse("This task repeats, so a tick must say which day it's for, and today.");
  }
  const used = finds(
    act.sql,
    `SELECT 1 FROM ticks WHERE id = ?1
     UNION ALL SELECT 1 FROM gone WHERE kind = ${RowKind.TICK} AND id = ?1`,
    change.tickId,
  );
  if (used) refuse("A tick with this id already exists.");
  if (!settleTick(act, item.id, change.occurrence)) return;
  if (tickOf(act, item.id, change.occurrence)) return;
  insert(act.sql, "ticks", {
    id: change.tickId,
    item_id: item.id,
    occurrence: change.occurrence,
    done_by: act.memberId,
    done_at: act.at,
    change_id: act.changeId,
    seq: act.seq,
  });

  if (!repeats) return;
  const [series, history] = [seriesOf(item), historyOf(act.sql, item.id)];
  const current = currentOccurrence(series, history, change.today, "UTC");
  if (current?.occurrence !== change.occurrence) return;
  const next = afterTick(series, history, change.occurrence, change.today);
  if (next) setValue(act, item, "when", { ...whenColumns(next.when), repeat: next.repeat });
}

/** Unticks a task for an occurrence, whoever ticked it, unless a later tick won. One the tick moved
 *  on goes back, unless its date changed since. */
export function untick(act: Act, change: ItemUntick): void {
  refuseNotOccurrence(change.occurrence);
  const item = taskFor(act, change.itemId);
  if (!item || !settleTick(act, item.id, change.occurrence)) return;
  const ticked = tickOf(act, item.id, change.occurrence);
  if (!ticked) return;
  act.sql.exec("DELETE FROM ticks WHERE id = ?", ticked.id);
  markGone(act, RowKind.TICK, [ticked.id], item);

  const when = whenOf(item);
  const setAt = setAtOf(item);
  if (!when || change.occurrence === "" || setAt.when?.[1] !== ticked.change_id) return;
  const back = beforeTick({ ...seriesOf(item), when }, change.occurrence);
  const ruleChanged = (setAt.repeat?.[0] ?? 0) > setAt.when[0];
  const repeat = ruleChanged ? item.repeat : back.repeat;
  setValue(act, item, "when", { ...whenColumns(back.when), repeat });
}

/** Turns an item back into a line of text, if nothing keeps it an item. One without a title goes
 *  altogether, as a line with nothing in it would. */
export function turnIntoText(act: Act, change: ItemTurnIntoText): void {
  const stored = storedItem(act.sql, change.itemId);
  const item = stored && itemFor(act, change.itemId);
  if (!item) return;
  const { id } = item;
  const holds = {
    rows: finds(
      act.sql,
      `SELECT 1 FROM items WHERE parent_id = ?1 AND deleted_at IS NULL
       UNION ALL SELECT 1 FROM lines WHERE parent_id = ?1 AND deleted_at IS NULL`,
      id,
    ),
    ticks: finds(act.sql, "SELECT 1 FROM ticks WHERE item_id = ?", id),
    ink: finds(act.sql, "SELECT 1 FROM drawings WHERE item_id = ?", id),
    links: finds(
      act.sql,
      "SELECT 1 FROM lines WHERE deleted_at IS NULL AND instr(text, ?) > 0",
      `](item:${id})`,
    ),
  };
  if (item.parent_id === null || item.space_kind === SpaceKind.BUDGET) return;
  const values = { task: item.task !== 0, icon: item.icon, when: whenMessage(whenOf(item)) };
  if (!turnsIntoText(values, holds)) return;
  if (item.title === "") {
    write(act, "items", id, setAtOf(item), {
      deleted_at: act.now,
      deleted_by: act.memberId,
      deletion_id: act.changeId,
    });
  } else {
    turnItemIntoLine(act, item);
  }
}

/** Sets a value of an item, unless a later change to it won. */
export function setValue(
  act: Act,
  item: StoredItem,
  value: string,
  columns: Record<string, SqlStorageValue>,
): void {
  const setAt = setAtOf(item);
  if (wins(act, setAt, value)) write(act, "items", item.id, setAt, columns);
}

const oneDate = "One date of something that repeats can't repeat on its own.";

function notSpace(item: StoredItem | null): StoredItem | null {
  if (item?.parent_id === null) refuse(refusals.spaceStays);
  return item;
}

function taskFor(act: Act, id: string): StoredItem | null {
  const item = itemFor(act, id);
  if (item && item.task === 0) refuse("Only a task can be ticked.");
  return item;
}

function whenMessage(when: WhenValue | null): When | undefined {
  return when ? { $typeName: "foyer.documents.v1.When", ...when } : undefined;
}

function repeatIn(repeat: string): string {
  const rule = repeat === "" ? null : parseRepeat(repeat);
  return rule ? formatRepeat(rule) : repeat;
}

function refuseNotOccurrence(occurrence: string): void {
  if (occurrence !== "" && !isIsoDate(occurrence))
    refuse("An occurrence is a day, as in “2026-12-22”.");
}

function tickOf(act: Act, itemId: string, occurrence: string) {
  return first<{ id: string; change_id: string }>(
    act.sql,
    "SELECT id, change_id FROM ticks WHERE item_id = ? AND occurrence = ?",
    itemId,
    occurrence,
  );
}

function settleTick(act: Act, itemId: string, occurrence: string): boolean {
  const last = first<{ at: number; change_id: string }>(
    act.sql,
    "SELECT at, change_id FROM last_ticks WHERE item_id = ? AND occurrence = ?",
    itemId,
    occurrence,
  );
  if (!wins(act, last ? { tick: [last.at, last.change_id] } : {}, "tick")) return false;
  act.sql.exec(
    "INSERT OR REPLACE INTO last_ticks (item_id, occurrence, at, change_id) VALUES (?, ?, ?, ?)",
    itemId,
    occurrence,
    act.at,
    act.changeId,
  );
  return true;
}
