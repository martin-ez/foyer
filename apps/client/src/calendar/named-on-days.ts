import { canBeTicked, dayOf, lastDayOf, shownIn, timeOf, type WhenValue } from "@foyer/shared";
import { clock } from "../household/clock";
import type { DayPlace } from "./held-on-days";

/** What a day of a month has room to name besides what it names already: anything more, only what
 *  lasts several days, as bars, or nothing. */
export type Room = "any" | "lasting" | "none";

type Tickable = Parameters<typeof canBeTicked>[0];

const rooms = new Set<{ day: string; room: Room }>();

/** Notes the room of a day of the month on the screen, until what it gives is called. */
export function addRoom(day: string, room: Room): () => void {
  const noted = { day, room };
  rooms.add(noted);
  return () => rooms.delete(noted);
}

/** Whether days show something by its name once it's let go of at a place of them. A week and a month
 *  only count the tasks with only a day, and a month names what each day has room for. */
export function isNamedOver(
  { over, day }: Pick<DayPlace, "over" | "day">,
  item: Tickable,
  when: WhenValue,
): boolean {
  if (over === "hours" || over === "list") return true;
  if (isOnlyCounted(item, when)) return false;
  return over === "heading" || hasRoomFor(day, when);
}

/** Whether the calendar only counts something among a day's tasks, without its name. */
export function isOnlyCounted(item: Tickable, when: WhenValue): boolean {
  return canBeTicked(item) && !isLong(when) && timeOf(shownHere(when).starts) === "";
}

function hasRoomFor(day: string, when: WhenValue): boolean {
  const days = [...rooms];
  if (isLong(when)) return days.some(({ room }) => room !== "none");
  return days.some((each) => each.day === day && each.room === "any");
}

function isLong(when: WhenValue): boolean {
  const shown = shownHere(when);
  return lastDayOf(shown) !== dayOf(shown.starts);
}

function shownHere(when: WhenValue): WhenValue {
  return shownIn(when, clock.get().timeZone);
}
