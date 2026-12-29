import { timeOfDay } from "@foyer/shared";
import { useSyncExternalStore } from "react";
import { followSight } from "../frame/sight";
import { clock, dayAt } from "./clock";

const looksEvery = 10_000;

/** How many minutes of the day have gone by here, following the clock. */
export function useMinuteOfDay(): number {
  return useSyncExternalStore(followMinutes, minuteOfDay);
}

/** Whether something that's over at a moment is over by now. What lasts until the end of the day
 *  Foyer shows isn't until it shows the next one. */
export function isOver(overAt: string | null): boolean {
  const { today } = clock.get();
  return overAt !== null && overAt <= earlier(momentNow(), `${today}T23:59`);
}

/** How many minutes of the day have gone by here. */
export function minuteOfDay(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

function momentNow(): string {
  return `${dayAt(Date.now())}T${timeOfDay(minuteOfDay())}`;
}

function earlier(one: string, other: string): string {
  return one < other ? one : other;
}

const followers = new Set<() => void>();
let stopLooking: (() => void) | null = null;

/** Calls `changed` each time the clock may show another minute, or Foyer another day, until what it
 *  gives is called. */
export function followMinutes(changed: () => void): () => void {
  followers.add(changed);
  stopLooking ??= lookAtMinutes(() => {
    for (const follower of [...followers]) follower();
  });
  return () => {
    followers.delete(changed);
    if (followers.size > 0) return;
    stopLooking?.();
    stopLooking = null;
  };
}

function lookAtMinutes(tell: () => void): () => void {
  const timer = setInterval(tell, looksEvery);
  const stops = [followSight(tell), clock.follow(tell)];
  return () => {
    clearInterval(timer);
    for (const stop of stops) stop();
  };
}
