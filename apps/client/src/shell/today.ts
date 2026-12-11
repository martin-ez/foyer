import { useSyncExternalStore } from "react";
import { localToday } from "../page/calendar-date";

/** Today's date as views show it, by the device's clock and time zone, as an ISO 8601 date. While
 *  Foyer is on the screen it stays on the day it shows, even past midnight: the first time Foyer is
 *  opened again on a new day, it moves on, at the same moment in every view. */
export function useToday(): string {
  return useSyncExternalStore(onNewDay, todayShown);
}

/** Today's date as views last heard it. */
export function todayShown(): string {
  return today;
}

/** The day views showed before today, once Foyer has moved on to a new day while it runs, or null
 *  when today is the first day it has shown. */
export function dayBefore(): string | null {
  return before;
}

/** Calls `listener` each time views move on to a new day, until the function it returns is called. */
export function onNewDay(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tells the views that Foyer has gone from the screen, such as into the background or behind
 *  another window. */
export function foyerLeft(): void {
  away = true;
}

/** Tells the views that Foyer is on the screen again: on a new day, they move on to it. */
export function foyerOpened(): void {
  if (!away) return;
  away = false;
  const now = localToday();
  if (now === today) return;
  before = today;
  today = now;
  for (const listener of [...listeners]) listener();
}

const listeners = new Set<() => void>();
let today = localToday();
let before: string | null = null;
let away = false;
