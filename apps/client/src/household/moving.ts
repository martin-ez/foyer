import {
  changesOneDate,
  dayOf,
  lastDayOf,
  moveAll,
  moveDate,
  shownIn,
  type WhenValue,
} from "@foyer/shared";
import { dueWords } from "../budget/budget-words";
import { messages, named } from "../frame/messages";
import type { Doing } from "../writing/moves";
import { clock } from "./clock";
import { endWords, movedWords } from "./date-words";
import type { Household } from "./household";
import { movedAllWords } from "./repeat-words";

/** A date of an item: the occurrence it is, and when that's on. */
export type HeldDate = { id: string; occurrence: string; when: WhenValue };

/** Moves one date of an item to `when`, or changes only when it `ends`, and says so, with a way to
 *  put it back, and to move all the dates of something that repeats. A bill is due from then on by
 *  the day it moved to, so it says when it's due next. */
export function moveOnCalendar(
  household: Household,
  doing: Doing,
  { id, occurrence, when: before }: HeldDate,
  when: WhenValue,
  ends = false,
) {
  const view = household.view.get();
  const item = view.item(id);
  if (!item || isSame(before, when)) return;
  const done = doing.make(...moveDate(item, { occurrence, when: before }, when));
  if (!done) return;
  const name = named(item.title || "No name");
  const moved = household.view.get().item(id) ?? item;
  const words = moved.budget
    ? dueWords(moved, clock.get().today)
    : ends
      ? endWords(when, clock.get(), isOnDays(before))
      : movedWords(when, clock.get());
  const undo = () => doing.takeBack(done);
  if (!changesOneDate(item)) return messages.sayAbout(done, `${name} ${words}`, undo);
  const moveThemAll = () => {
    const now = household.view.get();
    const series = now.item(id);
    const known = now.historyOf(id).changed ?? [];
    const all = series ? doing.make(...moveAll(series, known, occurrence, when)) : null;
    if (!all) return;
    const after = household.view.get().item(id) ?? item;
    messages.sayAbout(all, `${name} ${movedAllWords(after, when, clock.get())}`, () => {
      doing.takeBack(all);
      undo();
    });
  };
  messages.sayAbout(
    done,
    `${name} ${words}, just this once`,
    { title: "Move them all", go: moveThemAll },
    undo,
  );
}

function isOnDays(when: WhenValue): boolean {
  const shown = shownIn(when, clock.get().timeZone);
  return lastDayOf(shown) !== dayOf(shown.starts);
}

function isSame(one: WhenValue, other: WhenValue): boolean {
  const { timeZone } = clock.get();
  const [mine, its] = [shownIn(one, timeZone), shownIn(other, timeZone)];
  return mine.starts === its.starts && mine.ends === its.ends;
}
