import { type ChangeValue, change, placeAfter } from "./actions";
import type { Item } from "./gen/foyer/documents/v1/item_pb";
import { newId } from "./id";
import { limitTitle } from "./item";
import { moveRowsToEnd } from "./moving";
import { defaultSpaceColour } from "./space-colour";
import type { DocumentRows, Written } from "./writing";

/** Whether an item is a habit someone still has: not one they deleted, whose days are kept. */
export function isGoingOn(item: Item): boolean {
  return item.habit !== undefined && !item.habit.endedAt;
}

/** Adds a habit at the end of a member's Habits, in the colour the fewest of those going on have. */
export function addHabit({ id: parentId, rows }: DocumentRows, title = ""): Written {
  const id = newId();
  const { position, changes } = placeAfter(parentId, rows, id, rows.at(-1)?.id ?? null);
  const goingOn = rows.flatMap((row) => (row.is === "item" && isGoingOn(row.item) ? row.item : []));
  const colour = defaultSpaceColour(goingOn.map(({ habit }) => habit?.colour ?? ""));
  const value = { itemId: id, parentId, position, title: limitTitle(title), habit: { colour } };
  return { id, changes: [...changes, change({ case: "itemCreate", value })] };
}

/** Changes a habit's colour, on every day it was done. */
export function changeHabitColour(itemId: string, colour: string): ChangeValue {
  return change({ case: "habitSetColour", value: { itemId, colour } });
}

/** Deletes a habit. One that was ever done, `isTicked`, only ends: it loses its date and what's on
 *  its page, whose items and lines are `inside`, and keeps the days it was done. One that never was,
 *  or that ended already, goes altogether. */
export function deleteHabit(
  { id: itemId, habit, when, repeat }: Item,
  { isTicked, inside }: { isTicked: boolean; inside: Iterable<string> },
): ChangeValue[] {
  if (!isTicked || habit?.endedAt) return [change({ case: "delete", value: { id: itemId } })];
  return [
    change({ case: "habitSetEnded", value: { itemId, ended: true } }),
    ...(repeat === "" ? [] : [change({ case: "itemSetRepeat", value: { itemId } })]),
    ...(when ? [change({ case: "itemSetWhen", value: { itemId } })] : []),
    ...[...inside].map((id) => change({ case: "delete", value: { id } })),
  ];
}

/** Starts a habit that was deleted again, with all its days, at the end of the member's Habits. */
export function startHabitAgain(itemId: string, habits: DocumentRows): ChangeValue[] {
  return [
    change({ case: "habitSetEnded", value: { itemId, ended: false } }),
    ...moveRowsToEnd(habits, [itemId]),
  ];
}
