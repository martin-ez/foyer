import {
  changesOneDate,
  dayOf,
  lastDayOf,
  moveAll,
  moveDate,
  shownIn,
  timesAllDates,
  type WhenValue,
} from "@foyer/shared";
import { dueWords } from "../budget/budget-words";
import { messages, named } from "../frame/messages";
import type { Doing } from "../writing/moves";
import { clock } from "./clock";
import { endWords, movedWords } from "./date-words";
import type { Household } from "./household";
import { movedAllWords, timedAllWords } from "./repeat-words";

/** A date of an item: the occurrence it is, and when that's on. */
export type HeldDate = { id: string; occurrence: string; when: WhenValue };

/** Moves one date of an item to `when`, or changes only when it `ends`. A message says so, with an
 *  Undo, unless it's `isInSight` there. That of something that repeats always shows, and offers to
 *  move all its dates, unless they only got their first time from this one. So does a bill's, which
 *  is due from then on by the day it moved to. */
export function moveOnCalendar(
  household: Household,
  doing: Doing,
  { id, occurrence, when: before }: HeldDate,
  when: WhenValue,
  { isInSight, ends = false }: { isInSight: () => boolean; ends?: boolean },
) {
  const view = household.view.get();
  const item = view.item(id);
  if (!item || isSameWhen(before, when)) return;
  const { changed } = view.historyOf(id);
  const done = doing.make(...moveDate(item, { occurrence, when: before }, when, changed));
  if (!done) return;
  const name = named(item.title || "No name");
  const moved = household.view.get().item(id) ?? item;
  const words = moved.budget
    ? dueWords(moved, clock.get().today)
    : ends
      ? endWords(when, clock.get(), isOnDays(before))
      : movedWords(when, clock.get());
  const undo = () => doing.takeBack(done);
  if (!changesOneDate(item)) {
    if (!moved.budget && isInSight()) return messages.speak(`${name} ${words}`);
    return messages.sayAbout(done, `${name} ${words}`, undo);
  }
  const timesAll = timesAllDates(item, when);
  const now = timesAll
    ? timedAllWords(moved, occurrence, when, clock.get())
    : `${words}, just this once`;
  if (timesAll && dayOf(when.starts) === occurrence) {
    return messages.sayAbout(done, `${name} ${now}`, undo);
  }
  const moveThemAll = () => {
    const latest = household.view.get();
    const series = latest.item(id);
    const known = latest.historyOf(id).changed ?? [];
    const all = series ? doing.make(...moveAll(series, known, occurrence, when)) : null;
    if (!all) return;
    const after = household.view.get().item(id) ?? item;
    messages.sayAbout(all, `${name} ${movedAllWords(after, when, clock.get())}`, () => {
      doing.takeBack(all);
      undo();
    });
  };
  messages.sayAbout(done, `${name} ${now}`, { title: "Move them all", go: moveThemAll }, undo);
}

function isOnDays(when: WhenValue): boolean {
  const shown = shownIn(when, clock.get().timeZone);
  return lastDayOf(shown) !== dayOf(shown.starts);
}

/** Whether two times are the same one here, however each is written. */
export function isSameWhen(one: WhenValue, other: WhenValue): boolean {
  const { timeZone } = clock.get();
  const [mine, its] = [shownIn(one, timeZone), shownIn(other, timeZone)];
  return mine.starts === its.starts && mine.ends === its.ends;
}
