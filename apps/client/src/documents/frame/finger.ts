import { Store } from "./store";

/** Whether the finger on the screen holds something, so that a swipe doesn't take it too. */
export const fingerHolds = new Store(false);
