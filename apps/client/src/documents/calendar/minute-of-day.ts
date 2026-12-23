import { useSyncExternalStore } from "react";

const looksEvery = 10_000;

/** How many minutes of the day have gone by here, following the clock. */
export function useMinuteOfDay(): number {
  return useSyncExternalStore(follow, look);
}

function follow(changed: () => void): () => void {
  const timer = setInterval(changed, looksEvery);
  document.addEventListener("visibilitychange", changed);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", changed);
  };
}

function look(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}
