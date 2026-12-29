import { Store } from "./store";

/** What the finger on the screen holds, so that a swipe doesn't take it too, and what it pressed no
 *  longer opens: a row of a page or of the menu, a date on the calendar, or a sheet that it turns,
 *  such as a month. */
export const fingerHolds = new Store<"row" | "date" | "sheet" | null>(null);

/** How long a finger rests on something before it takes hold of it, in milliseconds. */
export const holdTakes = 380;

/** How long it rests on something in the calendar before it does, in milliseconds. */
export const calendarHoldTakes = 340;

/** How long after a finger lifts what it pressed can take to hear of it, in milliseconds. */
export const pressTakes = 100;

/** How far a finger can stray, in points, before it no longer rests where it is. */
export const staysWithin = 8;

/** How far a finger goes across, in points, before a swipe takes hold of what's under it. */
export const swipeTakesHold = 10;

/** What hears of the fingers and the mouse on the screen, wherever on it they are. */
export type PointerFollower = {
  moved: (event: PointerEvent) => void;
  /** Told once one is lifted, or taken away by the device. */
  ended: (event: PointerEvent) => void;
};
