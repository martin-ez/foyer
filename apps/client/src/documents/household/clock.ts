import { Store, useStore } from "../frame/store";
import type { Clock } from "./view";

/** The day it is here, and this device's time zone, followed as they change. */
export const clock = new Store<Clock>(now());

window.addEventListener("focus", look);
document.addEventListener("visibilitychange", look);
setInterval(look, 30_000);

/** The day it is here, and this device's time zone. */
export function useClock(): Clock {
  return useStore(clock);
}

/** The day it was here at a moment, in milliseconds since 1970. */
export function dayAt(at: number): string {
  const date = new Date(at);
  const two = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function look() {
  const { today, timeZone } = now();
  const before = clock.get();
  if (before.today !== today || before.timeZone !== timeZone) clock.set({ today, timeZone });
}

function now(): Clock {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return { today: dayAt(Date.now()), timeZone };
}
