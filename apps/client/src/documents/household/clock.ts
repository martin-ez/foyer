import { Store, useStore } from "../frame/store";
import type { Clock } from "./view";

/** The day it is here, and this device's time zone. */
export const clock = new Store<Clock>(now());

/** The day it is here, and this device's time zone. */
export function useClock(): Clock {
  return useStore(clock);
}

/** The day it was here at a moment, in milliseconds since 1970. */
export function dayAt(at: number): string {
  const date = new Date(at);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The time it was here at a moment, in milliseconds since 1970, as clocks write it. */
export function timeAt(at: number): string {
  const date = new Date(at);
  return `${date.getHours()}:${two(date.getMinutes())}`;
}

/** Sets the clock to the day it is now. */
export function lookAtClock() {
  const { today, timeZone } = now();
  const before = clock.get();
  if (before.today !== today || before.timeZone !== timeZone) clock.set({ today, timeZone });
}

function two(part: number): string {
  return String(part).padStart(2, "0");
}

function now(): Clock {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return { today: dayAt(Date.now()), timeZone };
}
