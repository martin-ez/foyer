import { addDays, type EventTime, minutesOf, timeOfDay } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { EventTimeDraft } from "../calendar/events";
import type { ItemsUnderDeleted, SyncState } from "../sync/household-sync";

/** What turning a task looks at: the household as the device holds it. */
export type Household = Pick<SyncState, "items" | "stickers" | "completions" | "spaces">;

/** Where the items under a task go when it becomes an event, which holds none: up to its own
 *  parent, or to the top of its space. */
export type ItemsUnderTurned = Exclude<ItemsUnderDeleted, "delete">;

/** An event's time filled in from a task: at its time for an hour, or all day on its date, or all
 *  day today when it has none. */
export function eventDraftOfTask(task: Item, today: string): EventTimeDraft {
  const day = task.date === "" ? today : task.date;
  if (task.date === "" || task.time === "") {
    return { allDay: true, startsOn: day, endsOn: day, startTime: "09:00", endTime: "10:00" };
  }
  const end = minutesOf(task.time) + 60;
  return {
    allDay: false,
    startsOn: day,
    endsOn: end >= minutesInDay ? addDays(day, 1) : day,
    startTime: task.time,
    endTime: timeOfDay(end),
  };
}

const minutesInDay = 24 * 60;

/** What turning a task into a note changes, as sentences to show before it's done. */
export function changesIntoNote(task: Item, household: Household): string[] {
  const cleared = [
    task.date !== "" && "date",
    task.time !== "" && "time",
    task.repeat !== "" && "repeat rule",
  ].filter((field): field is string => field !== false);
  const changes: string[] = [];
  if (cleared.length > 0) {
    const are = cleared.length > 1 ? "are" : "is";
    changes.push(`Its ${listed(cleared)} ${are} cleared, since notes have no date.`);
  }
  if (stickersOf(task, household).onCalendar > 0) changes.push("It comes off the calendar.");
  if (stickersOf(task, household).onSpace > 0) {
    changes.push(`It comes off ${pageOf(task.spaceId, household.spaces)}.`);
  }
  const under = itemsDirectlyUnder(task, household).length;
  if (under > 0) changes.push(`${itemsCount(under, true)} under it stay${under > 1 ? "" : "s"}.`);
  if (ticked(task, household)) changes.push("Its ticks are kept, but not shown.");
  return changes;
}

/** What turning a task into an event in a space changes, as sentences to show before it's done. */
export function changesIntoEvent(
  task: Item,
  into: { spaceId: string; under: ItemsUnderTurned },
  household: Household,
): string[] {
  const { spaces, items } = household;
  const changes: string[] = [];
  const moving = into.spaceId !== task.spaceId;
  const parent = task.parentId ? items.get(task.parentId) : undefined;
  const under = itemsDirectlyUnder(task, household).length;
  if (under > 0) {
    const to =
      into.under === "move-up" && parent
        ? `up to “${parent.title}”`
        : `to the top of ${nameOf(task.spaceId, spaces)}`;
    changes.push(
      `Events hold no items, so ${itemsCount(under, false)} under it move${under > 1 ? "" : "s"} ${to}.`,
    );
  }
  if (moving) changes.push(`It moves to ${nameOf(into.spaceId, spaces)}.`);
  if (moving && parent) changes.push(`It comes out of “${parent.title}”.`);
  if (task.repeat !== "") changes.push("It stops repeating, and becomes one event.");
  if (task.time !== "") changes.push("Its time of day gives way to the event's time.");
  const { onSpace, onCalendar } = stickersOf(task, household);
  if (onSpace > 0) changes.push(`It comes off ${pageOf(task.spaceId, spaces)}.`);
  changes.push(
    onCalendar > 0
      ? "Its stickers on the calendar stay, on the event's first day."
      : "It goes on the calendar, on its first day.",
  );
  changes.push(`It's added to the Google calendar of ${nameOf(into.spaceId, spaces)}.`);
  if (ticked(task, household)) changes.push("Its ticks are kept, but not shown.");
  return changes;
}

/** What stops a task becoming an event at `time`, with `withCalendar` the spaces that can hold
 *  events, or null when nothing does. */
export function whyNotAnEvent(
  withCalendar: readonly Space[],
  time: EventTime | { problem: string },
): string | null {
  if (withCalendar.length === 0) {
    return "Events go in spaces with a Google calendar, and none has one yet.";
  }
  return "problem" in time ? time.problem : null;
}

/** The items directly under an item. */
export function itemsDirectlyUnder(item: Item, household: Pick<Household, "items">): Item[] {
  return [...household.items.values()].filter(({ parentId }) => parentId === item.id);
}

function stickersOf(task: Item, { stickers }: Household) {
  let onSpace = 0;
  let onCalendar = 0;
  for (const { itemId, pageId, occurrence } of stickers.values()) {
    if (itemId !== task.id) continue;
    if (occurrence !== "") onCalendar += 1;
    else if (pageId.startsWith(`space:${task.spaceId}:`)) onSpace += 1;
  }
  return { onSpace, onCalendar };
}

function ticked(task: Item, { completions }: Household): boolean {
  return [...completions.values()].some(({ itemId }) => itemId === task.id);
}

function nameOf(spaceId: string, spaces: readonly Space[]): string {
  const space = spaces.find(({ id }) => id === spaceId);
  if (!space) return "its space";
  return space.kind === SpaceKind.INBOX ? "the Inbox" : space.name;
}

function pageOf(spaceId: string, spaces: readonly Space[]): string {
  const name = nameOf(spaceId, spaces);
  return name === "its space" ? "its space's page" : `${name}'s page`;
}

function itemsCount(count: number, capital: boolean): string {
  const the = capital ? "The" : "the";
  return count === 1 ? `${the} item` : `${the} ${count} items`;
}

function listed(words: readonly string[]): string {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}
