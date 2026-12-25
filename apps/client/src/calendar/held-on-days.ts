import {
  addDays,
  daysBetween,
  endingOn,
  lasting,
  putOn,
  shownIn,
  type WhenValue,
  writtenAs,
} from "@foyer/shared";
import { Store } from "../frame/store";
import { heldLength, heldStart, step } from "./day-layout";
import type { Holdable, Lies } from "./holdable";

/** Somewhere on the days of a wide screen: an hour, so many minutes into a day, a day's heading
 *  above the hours, a day of the month, or the list beside the hours of today. */
export type DayPlace =
  | { over: "hours"; day: string; at: number }
  | { over: "heading" | "month" | "list"; day: string };

/** Something held over the days, with the first and the last day it's on. An `isRow` one is from a
 *  list, so the card that's under the finger says what it is. */
export type HeldThing = Holdable & { first: string; last: string; isRow?: boolean };

/** What someone holds over the days, as it would be if they let go of it now: on the days from `day`
 *  to `last`, and `at` some minutes into the first, or null without a time. */
export type HeldOnDays = {
  /** What it is, or null for something new. */
  thing: HeldThing | null;
  /** Whether it moves, only ends elsewhere, or is being drawn. */
  does: "moves" | "ends" | "draws";
  over: DayPlace["over"];
  day: string;
  last: string;
  at: number | null;
  minutes: number;
};

/** What someone holds over the days of a wide screen, or null for nothing. */
export const heldOnDays = new Store<HeldOnDays | null>(null);

/** How something was when someone took hold of it, and how far into it they did: in minutes, or in
 *  days for what lasts several. */
export type Taken = { held: HeldOnDays; by: number };

/** Whether what's held is on whole days, as what lasts several is, and not on one. */
export function isOverDays({ thing, does, at }: HeldOnDays): boolean {
  return thing ? thing.first !== thing.last : does === "draws" && at === null;
}

/** Whether what's held would go to a day itself, in its heading or in the month. */
export function goesToDay(held: HeldOnDays, day: string): boolean {
  const { over } = held;
  return (over === "heading" || over === "month") && held.day === day && !isOverDays(held);
}

/** What the hours of a day show of what's held over them. It lies where it was, or for null, across
 *  the whole day, and is new without a `thing`. */
export type HeldAtHour = Pick<HeldOnDays, "minutes"> & {
  at: number;
  lies: Lies | null;
  thing: Pick<HeldThing, "name" | "hue"> | null;
  sized: boolean;
};

/** What's held over the hours of a day, or null when nothing is. */
export function heldAtHour(held: HeldOnDays | null, day: string): HeldAtHour | null {
  if (held?.over !== "hours" || held.day !== day || held.at === null) return null;
  const { thing, does, at, minutes } = held;
  const was = thing?.first === day ? thing.on : null;
  return {
    at,
    minutes,
    lies: was?.at === at ? was.lies : null,
    thing: thing && { name: thing.name, hue: thing.hue },
    sized: does === "ends",
  };
}

/** How what's held looks where it is, by its place: paler while it moves, and gone while its end
 *  does. */
export function lookOfHeld(
  held: HeldOnDays | null,
): { place: string; look: "pale" | "gone" } | null {
  if (!held?.thing || isOverDays(held)) return null;
  return { place: held.thing.place, look: held.does === "ends" ? "gone" : "pale" };
}

const taskStep = 30;

/** Where a row of a list goes from a place of the days: at the half hours. */
export function placeForRow(place: DayPlace): DayPlace {
  return place.over === "hours" ? { ...place, at: heldStart(place.at, 0, taskStep) } : place;
}

/** Whether two places of the days are the same. */
export function isSamePlace(one: DayPlace, other: DayPlace): boolean {
  if (one.over !== other.over || one.day !== other.day) return false;
  return one.over !== "hours" || other.over !== "hours" || one.at === other.at;
}

/** What's known of the date of a row of a list, for it to go to the days. */
export type HeldRow = Omit<HeldThing, "isRow" | "on">;

/** A row of a list as it would be at a place of the days, which is where it starts. */
export function rowOver(row: HeldRow, place: DayPlace): HeldOnDays {
  const thing = { ...row, on: null, isRow: true };
  const taken = takenAt(thing, "moves", { ...place, day: row.first });
  return carriedTo(taken, place) ?? taken.held;
}

/** Takes hold of something, or of its end, at a place of the days. */
export function takenAt(thing: HeldThing, does: "moves" | "ends", place: DayPlace): Taken {
  const { first, last, on, minutes } = thing;
  const at = on?.at ?? null;
  const held = { thing, does, over: place.over, day: first, last, at, minutes };
  if (first !== last) return { held, by: does === "ends" ? 0 : daysBetween(first, place.day) };
  const isAtHour = place.over === "hours" && at !== null;
  return { held, by: isAtHour ? place.at - at - (does === "ends" ? minutes : 0) : 0 };
}

/** Starts drawing something new at a place of the days: at an hour, or over whole days. */
export function drawnFrom(place: DayPlace): Taken {
  const { over, day } = place;
  const at = place.over === "hours" ? Math.floor(place.at / step) * step : null;
  return {
    held: { thing: null, does: "draws", over, day, last: day, at, minutes: step },
    by: 0,
  };
}

/** What someone took hold of, once it's carried to a place, or null when it can't go there. */
export function carriedTo({ held, by }: Taken, place: DayPlace): HeldOnDays | null {
  const { thing, does, day, last, at } = held;
  const { over } = place;
  if (does === "draws" && at === null) {
    const [first, end] = place.day < day ? [place.day, day] : [day, place.day];
    return { ...held, over, day: first, last: end };
  }
  if (thing && thing.first !== thing.last) {
    if (does === "ends") {
      const [, latest = day] = [day, place.day].sort();
      return { ...held, over, last: latest };
    }
    const first = addDays(place.day, -by);
    return { ...held, over, day: first, last: addDays(first, daysBetween(day, last)) };
  }
  if (does === "moves") {
    const to = { ...held, day: place.day, last: place.day };
    if (place.over === "month") return { ...to, over };
    if (place.over !== "hours" || thing?.isTimeless) {
      return { ...to, over: over === "hours" ? "heading" : over, at: null };
    }
    const start = heldStart(place.at - by, 0, at === null ? taskStep : step);
    return { ...to, over, at: start };
  }
  if (place.over !== "hours" || at === null) return null;
  if (does === "ends") return { ...held, over, minutes: heldLength(at, place.at - by) };
  const end = Math.round(place.at / step) * step;
  return { ...held, over, at: Math.min(at, end), minutes: Math.max(step, Math.abs(end - at)) };
}

/** When something held is once someone lets go of it, or null for something new. */
export function whenHeldOn(held: HeldOnDays, timeZone: string): WhenValue | null {
  const { thing, does, over, day, last, at, minutes } = held;
  if (!thing || does === "draws") return null;
  const isLong = thing.first !== thing.last;
  if (does === "ends") {
    const here = shownIn(thing.when, timeZone);
    const ended = isLong ? endingOn(here, last > day ? last : null) : lasting(here, minutes);
    return writtenAs(thing.when, ended, timeZone);
  }
  if (isLong || over === "month") return putOn(thing.when, { day, timeZone });
  return putOn(thing.when, { day, at, timeZone });
}
