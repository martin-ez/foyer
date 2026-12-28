import { Store } from "../frame/store";

/** The day someone looks at in the quilt, on the page of their Habits and on each habit's, or null
 *  for today. */
export const quiltDay = new Store<string | null>(null);

/** Shows a day of the quilt, or without one, today. */
export function showQuiltDay(day?: string, today?: string) {
  quiltDay.set(day === undefined || day === today ? null : day);
}

/** How far from its last week someone last scrolled a quilt, in points, for as long as the app is
 *  open. */
export const quiltScrolled = { fromEnd: 0 };

/** How wide the last quilt drawn was, in points, as the next one most likely is. */
export const quiltDrawn = { wide: 0 };
