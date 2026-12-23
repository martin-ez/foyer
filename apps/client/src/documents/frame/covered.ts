import { Store } from "./store";

/** How much of the screen's bottom is covered while someone writes, by the keyboard, or what's in
 *  its place, and the toolbar over it, in points. */
export const covered = new Store(0);
