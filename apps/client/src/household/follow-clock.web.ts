import { lookAtClock } from "./clock";

const events = ["pointerdown", "focus", "visibilitychange"] as const;

/** Keeps the clock right until the function it gives is called. A new day shows once someone touches
 *  the app or comes back to it, never while they only look at it. */
export function followClock(): () => void {
  lookAtClock();
  for (const event of events) window.addEventListener(event, lookAtClock, true);
  return () => {
    for (const event of events) window.removeEventListener(event, lookAtClock, true);
  };
}
