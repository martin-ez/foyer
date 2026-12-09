import { useSyncExternalStore } from "react";
import { localToday } from "../page/calendar-date";

/** Today's date by the device's clock and time zone, as an ISO 8601 date, which moves on within a
 *  minute of midnight, at the same moment in every view. */
export function useToday(): string {
  return useSyncExternalStore(onNewDay, todayByClock);
}

/** Today's date as views last heard it, by the device's clock and time zone. */
export function todayByClock(): string {
  return today;
}

/** Calls `listener` once each new day starts, within a minute of midnight, until the function it
 *  returns is called. One clock checks the day for every listener. */
export function onNewDay(listener: () => void): () => void {
  listeners.add(listener);
  checkDay();
  clock ??= setInterval(checkDay, minute);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0 || clock === undefined) return;
    clearInterval(clock);
    clock = undefined;
  };
}

const minute = 60_000;
const listeners = new Set<() => void>();
let today = localToday();
let clock: ReturnType<typeof setInterval> | undefined;

function checkDay(): void {
  const now = localToday();
  if (now === today) return;
  today = now;
  for (const listener of [...listeners]) listener();
}
