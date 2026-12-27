import { isExplainedOnce } from "@foyer/shared";
import {
  type HabitSetColour,
  type HabitSetEnded,
  type ItemCreate,
  type PuzzleSetExplained,
  RepeatFrom,
} from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { type Act, finds, insert, refuse, wins } from "./act";
import { refuseNotColour } from "./spaces";
import { isHabit, itemFor, refusals, type StoredItem, setAtOf, whenColumns, write } from "./things";

/** Refuses an item that would go in a member's Habits without being a habit, or the other way
 *  round, and a habit that starts as something it can't be. */
export function refuseNotForHabits(change: ItemCreate, inHabits: boolean): void {
  const { habit } = change;
  if (inHabits !== (habit !== undefined)) refuse(refusals.inHabits);
  if (!habit) return;
  if (change.task) refuse(notTask);
  if (change.seriesId !== "") refuse("One date of a habit can't be a habit of its own.");
  if (habit.endedAt) refuse("A new habit can't be deleted already.");
  if (habit.puzzle) refuse("Everyone has a daily puzzle already, and only one.");
  refuseNotColour(habit.colour);
}

/** Makes an item just added to a member's Habits a habit. */
export function addHabit(act: Act, itemId: string, colour: string): void {
  insert(act.sql, "habits", { item_id: itemId, colour });
}

/** Remembers that something about the daily puzzle was explained to its member. */
export function setExplained(act: Act, { itemId, name }: PuzzleSetExplained): void {
  const item = itemFor(act, itemId, { puzzleToo: true });
  if (!item) return;
  if (item.is_puzzle === 0) refuse("That isn't the daily puzzle.");
  if (!isExplainedOnce(name)) refuse("The daily puzzle has nothing by that name to explain.");
  act.sql.exec(
    `UPDATE habits SET explained = json_insert(explained, '$[#]', ?1)
     WHERE item_id = ?2 AND ?1 NOT IN (SELECT value FROM json_each(explained))`,
    name,
    item.id,
  );
  write(act, "items", item.id, setAtOf(item), {});
}

/** Refuses making a habit a task, or saying that it isn't one. */
export function refuseTaskForHabit(item: StoredItem): void {
  if (isHabit(item)) refuse(notTask);
}

/** Changes a habit's colour, on every day it was done. */
export function setHabitColour(act: Act, change: HabitSetColour): void {
  refuseNotColour(change.colour);
  setValue(act, change.itemId, "habitColour", { habits: { colour: change.colour } });
}

/** Deletes a habit but for the days it was done, with its date and how it repeats, or starts it
 *  again. */
export function setHabitEnded(act: Act, { itemId, ended }: HabitSetEnded): void {
  const undated = { ...whenColumns(null), repeat: "", repeat_from: RepeatFrom.UNSPECIFIED };
  setValue(act, itemId, "ended", {
    habits: { ended_at: ended ? act.at : null },
    items: ended ? undated : {},
  });
}

/** Whether an item is a habit that was deleted, which keeps no date. */
export function hasEnded(sql: SqlStorage, item: StoredItem): boolean {
  return (
    isHabit(item) &&
    finds(sql, "SELECT 1 FROM habits WHERE item_id = ? AND ended_at IS NOT NULL", item.id)
  );
}

const notTask = "A habit isn't a task. It can be ticked every day.";

type Columns = Record<string, SqlStorageValue>;

function setValue(
  act: Act,
  itemId: string,
  value: string,
  { habits, items = {} }: { habits: Columns; items?: Columns },
): void {
  const item = itemFor(act, itemId);
  if (!item) return;
  if (!isHabit(item)) refuse("That isn't a habit.");
  const setAt = setAtOf(item);
  if (!wins(act, setAt, value)) return;
  const names = Object.keys(habits).map((column) => `${column} = ?`);
  act.sql.exec(
    `UPDATE habits SET ${names.join(", ")} WHERE item_id = ?`,
    ...Object.values(habits),
    item.id,
  );
  write(act, "items", item.id, setAt, items);
}
