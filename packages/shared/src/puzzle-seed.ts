import { daysBetween } from "./dates";

/** Gives whole numbers by chance, each from 0 to one less than `count`. */
export type Below = (count: number) => number;

/** Which week a day such as "2026-12-28" is in, counted from the first one of 1970, and which day of
 *  it, from 0 for Monday. */
export function weekOf(day: string): { week: number; weekday: number } {
  const days = daysBetween(firstMonday, day);
  const week = Math.floor(days / 7);
  return { week, weekday: days - week * 7 };
}

const firstMonday = "1970-01-05";

/** Foyer's own random numbers, which are the same for the same `seed` on every device. */
export function randomNumbersFrom(seed: string): Below {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  }
  return (count) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) % count;
  };
}

/** `values` in an order that `below` picks. */
export function shuffled<T>(values: readonly T[], below: Below): T[] {
  const left = [...values];
  return values.map(() => left.splice(below(left.length), 1)[0] as T);
}
