import { Store } from "../frame/store";

/** The day someone looks at in the quilt, on the page of their Habits and on each habit's, or null
 *  for today. */
export const quiltDay = new Store<string | null>(null);

/** Shows a day of the quilt, or for null, today. */
export function showQuiltDay(day: string | null, today: string) {
  quiltDay.set(day === today ? null : day);
}

/** How far the quilt is scrolled from its last week, in points, for as long as the app is open. */
export const quiltScrolled = { fromEnd: 0 };
