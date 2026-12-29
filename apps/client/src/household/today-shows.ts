import { Store } from "../frame/store";

/** What Today can show on a phone: its list, or its hours. */
export type TodayShows = "list" | "hours";

const hoursOn = new Store<string | null>(null);

/** What someone chose for Today to show, which it does for as long as it's that day and Foyer is
 *  open. Every day starts with the list. */
export const todayShows = {
  get: (today: string): TodayShows => (hoursOn.get() === today ? "hours" : "list"),
  set: (shows: TodayShows, today: string) => hoursOn.set(shows === "hours" ? today : null),
  follow: hoursOn.follow,
};
