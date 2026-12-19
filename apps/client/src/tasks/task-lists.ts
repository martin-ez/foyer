import { addDays, byPosition } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { CalendarState, type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { Sticker } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import type { Completion } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import { billsInOrder, isBill } from "../budget/bills";
import { midnightOf, timeOf } from "../calendar/events";
import { byCardOrder } from "../cards/card-order";
import { titleOf } from "../notebook/notes";
import { currentOccurrence } from "./repeats";

/** Whether an item is ticked as a task is: a task, or a bill paid by hand. */
export function tickable(item: Pick<Item, "kind" | "paidByHand">): boolean {
  return item.kind === ItemKind.TASK || isBill(item);
}

/** The ids of the tasks and bills that are done: those with a completion for their current
 *  occurrence, a repeating task's or a bill's date, and none for a task that doesn't repeat. A task
 *  turned into a note or an event keeps its completions, but isn't done. */
export function doneTasks(
  items: ReadonlyMap<string, Item>,
  completions: Iterable<Completion>,
): Set<string> {
  return new Set(whoTicked(items, completions).keys());
}

/** The tasks that are done, as `doneTasks` finds them, each with the id of the member who ticked
 *  its current occurrence. */
export function whoTicked(
  items: ReadonlyMap<string, Item>,
  completions: Iterable<Completion>,
): Map<string, string> {
  const ticked = new Map<string, string>();
  for (const { itemId, occurrence, doneBy } of completions) {
    const item = items.get(itemId);
    if (item && tickable(item) && occurrence === currentOccurrence(item)) {
      ticked.set(itemId, doneBy);
    }
  }
  return ticked;
}

/** Who ticked the task a sticker shows, on the sticker's day: for a repeating task on a calendar
 *  page, whoever ticked that occurrence, and otherwise whoever ticked the task. Null while it's
 *  open, and for a sticker of anything but a task. */
export function stickerTickedBy(
  sticker: Pick<Sticker, "itemId" | "occurrence">,
  item: Item | undefined,
  completions: Iterable<Completion>,
): string | null {
  if (!item || item.kind !== ItemKind.TASK) return null;
  const onDay = item.repeat !== "" && sticker.occurrence !== "";
  const occurrence = onDay ? sticker.occurrence : currentOccurrence(item);
  for (const completion of completions) {
    if (completion.itemId === item.id && completion.occurrence === occurrence) {
      return completion.doneBy;
    }
  }
  return null;
}

/** A space's tasks, the notes holding tasks, and the items under them, in list order: the top
 *  ones by their positions in the space's list, each followed by the items under it, by their
 *  positions among them. */
export function spaceList(spaceId: string, items: Iterable<Item>): Item[] {
  return spaceTree(spaceId, items).map(({ item }) => item);
}

/** `spaceList`'s items, each with how deep it is: 0 at the top of the space, 1 under a top-level
 *  item, and so on. Everything under a listed item is listed, and a note at the top only while a
 *  task is under it, at any depth. A task whose parent isn't in the space is listed at the top. */
export function spaceTree(spaceId: string, items: Iterable<Item>): { item: Item; depth: number }[] {
  const inSpace = [...items].filter((item) => item.spaceId === spaceId);
  const byId = new Map(inSpace.map((item) => [item.id, item]));
  const inList = new Set<string>();
  for (const task of inSpace.filter(({ kind }) => kind === ItemKind.TASK)) {
    for (let at = byId.get(task.id); at && !inList.has(at.id); at = byId.get(at.parentId)) {
      inList.add(at.id);
    }
  }
  for (let grown = true; grown; ) {
    grown = false;
    for (const item of inSpace) {
      if (!inList.has(item.id) && inList.has(item.parentId)) {
        inList.add(item.id);
        grown = true;
      }
    }
  }
  const listable = inSpace.filter(({ id }) => inList.has(id));
  const parentOf = (item: Item) => (inList.has(item.parentId) ? item.parentId : "");
  const byParent = new Map<string, Item[]>();
  for (const item of listable)
    byParent.set(parentOf(item), [...(byParent.get(parentOf(item)) ?? []), item]);
  const listed: { item: Item; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (parentId: string, depth: number) => {
    for (const item of (byParent.get(parentId) ?? []).sort(byPosition)) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      listed.push({ item, depth });
      walk(item.id, depth + 1);
    }
  };
  walk("", 0);
  return listed;
}

/** The rows a list shows of `tree`, as `spaceTree` gives it, leaving out the items under those
 *  `folded`, each with how many items are right under it in the tree. */
export function shownTree(
  tree: readonly { item: Item; depth: number }[],
  folded: ReadonlySet<string>,
): { item: Item; depth: number; under: number }[] {
  const shown: { item: Item; depth: number; under: number }[] = [];
  let hiddenBelow: number | null = null;
  tree.forEach(({ item, depth }, index) => {
    let under = 0;
    for (const next of tree.slice(index + 1)) {
      if (next.depth <= depth) break;
      if (next.depth === depth + 1) under += 1;
    }
    if (hiddenBelow !== null && depth > hiddenBelow) return;
    hiddenBelow = folded.has(item.id) ? depth : null;
    shown.push({ item, depth, under });
  });
  return shown;
}

/** The ids of the items under an item, at any depth. */
export function itemsUnder(itemId: string, items: Iterable<Item>): string[] {
  const all = [...items];
  const under: string[] = [];
  const queue = [itemId];
  for (let parent = queue.shift(); parent !== undefined; parent = queue.shift()) {
    for (const item of all) {
      if (item.parentId === parent && item.id !== itemId && !under.includes(item.id)) {
        under.push(item.id);
        queue.push(item.id);
      }
    }
  }
  return under;
}

/** Whether an item can move into a space with everything under it, as the household allows: an
 *  event only into a space with a Google calendar, and an occurrence of a repeating event never,
 *  since it moves with its series in Google Calendar. Its own space always takes it. */
export function canMoveTo(
  item: Item,
  spaceId: string,
  items: ReadonlyMap<string, Item>,
  spaces: readonly Pick<Space, "id" | "kind" | "name" | "calendarState">[],
): boolean {
  return whyItStays(item, spaceId, items, spaces) === null;
}

/** Why an item can't move into a space with everything under it, as `canMoveTo` decides, said as
 *  a sentence, or null when it can. */
export function whyItStays(
  item: Item,
  spaceId: string,
  items: ReadonlyMap<string, Item>,
  spaces: readonly Pick<Space, "id" | "kind" | "name" | "calendarState">[],
): string | null {
  if (spaceId === item.spaceId) return null;
  const moving = [item.id, ...itemsUnder(item.id, items.values())].flatMap((id) => {
    const found = items.get(id);
    return found ? [found] : [];
  });
  if (moving.some(({ seriesId }) => seriesId !== "")) {
    return "A repeating event moves with its series, in Google Calendar.";
  }
  if (!moving.some(({ kind }) => kind === ItemKind.EVENT)) return null;
  const space = spaces.find(({ id }) => id === spaceId);
  if (space && space.calendarState !== CalendarState.NONE) return null;
  const name = !space ? "that space" : space.kind === SpaceKind.INBOX ? "the Inbox" : space.name;
  return `Events go in spaces with a Google calendar, and ${name} has none.`;
}

/** The tasks, notes and events whose names hold `search`, ignoring case, that an item could go
 *  under in the spaces given that `canGoIn` allows, at most `limit`: tasks and notes first, then
 *  events not over by `now` soonest first, then those over latest first. */
export function parentsFor(
  item: Item,
  search: string,
  known: { items: ReadonlyMap<string, Item>; spaces: readonly { id: string }[] },
  canGoIn: (spaceId: string) => boolean,
  now = Date.now(),
  limit = 5,
): Item[] {
  const wanted = search.trim().toLowerCase();
  if (wanted === "") return [];
  const excluded = new Set([item.id, item.parentId, ...itemsUnder(item.id, known.items.values())]);
  const seen = new Set(known.spaces.map(({ id }) => id));
  const found = [...known.items.values()].filter(
    (each) =>
      (each.kind === ItemKind.TASK ||
        each.kind === ItemKind.NOTE ||
        each.kind === ItemKind.EVENT) &&
      !excluded.has(each.id) &&
      seen.has(each.spaceId) &&
      canGoIn(each.spaceId) &&
      titleOf(each).toLowerCase().includes(wanted),
  );
  const events = found.flatMap((each) => {
    const time = timeOf(each);
    if (!time) return [];
    const [starts, ends] = time.allDay
      ? [midnightOf(time.startsOn), midnightOf(addDays(time.endsOn, 1))]
      : [time.startsAt, time.endsAt];
    return [{ event: each, starts, over: ends <= now }];
  });
  const coming = events.filter(({ over }) => !over).sort((a, b) => a.starts - b.starts);
  const over = events.filter(({ over }) => over).sort((a, b) => b.starts - a.starts);
  return [
    ...found.filter(({ kind }) => kind !== ItemKind.EVENT),
    ...[...coming, ...over].map(({ event }) => event),
  ].slice(0, limit);
}

/** The tasks under an item, at any depth, that aren't done. `done` holds the ids of the tasks that
 *  are done. */
export function openTasksUnder(
  itemId: string,
  items: ReadonlyMap<string, Item>,
  done: ReadonlySet<string>,
): Item[] {
  return itemsUnder(itemId, items.values()).flatMap((id) => {
    const item = items.get(id);
    return item && item.kind === ItemKind.TASK && !done.has(id) ? [item] : [];
  });
}

/** The items of every space that isn't archived, and of the Budget space once it has arrived,
 *  which a day's list and Today's event come from. */
export function listedItems(state: {
  items: ReadonlyMap<string, Item>;
  spaces: readonly { id: string }[];
  budget?: { space: { id: string } } | null;
}): Item[] {
  const listed = new Set(daySpaces(state).map(({ id }) => id));
  return [...state.items.values()].filter(({ spaceId }) => listed.has(spaceId));
}

/** The spaces a day's list draws from: those that aren't archived, and the Budget space, for its
 *  bills paid by hand, once it has arrived. */
export function daySpaces<S>(state: { spaces: readonly S[]; budget?: { space: S } | null }): S[] {
  return state.budget ? [...state.spaces, state.budget.space] : [...state.spaces];
}

/** The open tasks dated `today`, an ISO 8601 date, or earlier: overdue first, then those with a
 *  time, earliest first, then the rest, each by space in card order, then in list order, the Budget
 *  space giving its bills. `done` holds the ids of those done. Events under tasks aren't listed. */
export function todayList(
  today: string,
  spaces: readonly Space[],
  items: Iterable<Item>,
  done: ReadonlySet<string>,
): Item[] {
  return dayList(today, today, spaces, items, done);
}

/** The open tasks Today lists on `day`: on `today`, as `todayList` does; on any other day, only
 *  those dated that day, in the same order. */
export function dayList(
  day: string,
  today: string,
  spaces: readonly Space[],
  items: Iterable<Item>,
  done: ReadonlySet<string>,
): Item[] {
  const all = [...items];
  const listed = (date: string) => date === day || (day === today && date !== "" && date < day);
  const group = ({ date, time }: Item) => (date < day ? 0 : time !== "" ? 1 : 2);
  return [...spaces]
    .sort(byCardOrder)
    .flatMap((space) =>
      space.kind === SpaceKind.BUDGET ? billsInOrder(space.id, all) : spaceList(space.id, all),
    )
    .filter((item) => tickable(item) && listed(item.date) && !done.has(item.id))
    .sort((a, b) => group(a) - group(b) || (group(a) === 1 ? a.time.localeCompare(b.time) : 0));
}

/** The tasks a list showed open, in `shown`, ticked since: each still a task or a bill in `items`,
 *  with a completion for the occurrence it was shown at. Each is given as it is now but on the date
 *  it was shown at, as a repeating task's tick moves it on, with who ticked it. */
export function tickedSinceShown(
  shown: ReadonlyMap<string, Item>,
  items: ReadonlyMap<string, Item>,
  completions: Iterable<Completion>,
): Map<string, { item: Item; doneBy: string }> {
  const ticked = new Map<string, { item: Item; doneBy: string }>();
  const all = [...completions];
  for (const [id, was] of shown) {
    const item = items.get(id);
    if (!item || !tickable(item)) continue;
    const occurrence = currentOccurrence(was);
    const completion = all.find((done) => done.itemId === id && done.occurrence === occurrence);
    if (completion)
      ticked.set(id, { item: { ...item, date: was.date }, doneBy: completion.doneBy });
  }
  return ticked;
}
