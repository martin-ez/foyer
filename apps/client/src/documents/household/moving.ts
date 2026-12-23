import {
  changesOneDate,
  moveAll,
  moveDate,
  moveDateBack,
  shownIn,
  type WhenValue,
} from "@foyer/shared/documents";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { dueWords } from "../budget/budget-words";
import { messages, named } from "../frame/messages";
import { clock } from "./clock";
import { endWords, movedAllWords, movedWords } from "./date-words";
import type { Household } from "./household";

/** A date of an item: the occurrence it is, and when that's on. */
export type HeldDate = { id: string; occurrence: string; when: WhenValue };

/** Moves one date of an item to `when`, or changes only when it `ends`, and says so, with a way to
 *  put it back, and to move all the dates of something that repeats. A bill is due from then on by
 *  the day it moved to, so it says when it's due next. */
export function moveOnCalendar(
  household: Household,
  { id, occurrence, when: before }: HeldDate,
  when: WhenValue,
  ends = false,
) {
  const view = household.view.get();
  const item = view.item(id);
  if (!item || isSame(before, when)) return;
  const { changed = [] } = view.historyOf(id);
  const changes = moveDate(item, { occurrence, when: before }, when);
  if (changes.length === 0 || !household.make(...changes)) return;
  const name = named(item.title || "No name");
  const words = wordsOnceMoved(household.view.get().item(id) ?? item, when, ends);
  const undo = () => household.make(...moveDateBack(item, changed, occurrence));
  if (!changesOneDate(item)) return messages.say(`${name} ${words}`, undo);
  const moveThemAll = () => {
    const now = household.view.get();
    const series = now.item(id);
    const known = now.historyOf(id).changed ?? [];
    if (!series || !household.make(...moveAll(series, known, occurrence, when))) return;
    const { repeat = "" } = household.view.get().item(id) ?? {};
    messages.say(`${name} ${movedAllWords(when, repeat, clock.get())}`, () =>
      household.make(...moveDateBack(item, changed, occurrence, true)),
    );
  };
  messages.say(
    `${name} ${words}, just this once`,
    { title: "Move them all", go: moveThemAll },
    undo,
  );
}

function wordsOnceMoved(item: Item, when: WhenValue, ends: boolean): string {
  const now = clock.get();
  if (item.budget) return dueWords(item, now.today);
  return ends ? endWords(when, now) : movedWords(when, now);
}

function isSame(one: WhenValue, other: WhenValue): boolean {
  const { timeZone } = clock.get();
  const [mine, its] = [shownIn(one, timeZone), shownIn(other, timeZone)];
  return mine.starts === its.starts && mine.ends === its.ends;
}
