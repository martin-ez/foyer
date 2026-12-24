import { useSyncExternalStore } from "react";
import { followSight } from "../frame/sight";

const looksEvery = 10_000;

/** How many minutes of the day have gone by here, following the clock. */
export function useMinuteOfDay(): number {
  return useSyncExternalStore(follow, look);
}

function follow(changed: () => void): () => void {
  const timer = setInterval(changed, looksEvery);
  const stop = followSight(changed);
  return () => {
    clearInterval(timer);
    stop();
  };
}

function look(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}
