import { Store } from "./store";

/** Whether the finger on the screen holds something, so that a swipe doesn't take it too. */
export const fingerHolds = new Store(false);

/** How long a finger rests on something before it takes hold of it, in milliseconds. */
export const holdTakes = 380;

/** How long it rests on something in the calendar before it does, in milliseconds. */
export const calendarHoldTakes = 340;

/** How far a finger can stray, in points, before it no longer rests where it is. */
export const staysWithin = 8;

/** What hears of the fingers and the mouse on the screen, wherever on it they are. */
export type PointerFollower = {
  moved: (event: PointerEvent) => void;
  /** Told once one is lifted, or taken away by the device. */
  ended: (event: PointerEvent) => void;
};
