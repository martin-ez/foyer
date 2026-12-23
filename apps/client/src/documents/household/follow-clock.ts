import { lookAtClock } from "./clock";

const looksEvery = 30_000;

/** Keeps the clock right until the function it gives is called. */
export function followClock(): () => void {
  lookAtClock();
  const timer = setInterval(lookAtClock, looksEvery);
  window.addEventListener("focus", lookAtClock);
  document.addEventListener("visibilitychange", lookAtClock);
  return () => {
    clearInterval(timer);
    window.removeEventListener("focus", lookAtClock);
    document.removeEventListener("visibilitychange", lookAtClock);
  };
}
