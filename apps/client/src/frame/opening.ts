import { type Entry, entriesTo } from "./browser-history";
import { lastOf, type Trail } from "./trail";

const hour = 60 * 60 * 1000;

/** Where someone was on this device, and when they last were, in milliseconds since 1970. */
export type LastPlace = { trail: Trail; at: number };

/** Whether someone left so long ago that Foyer opens on Today again. */
export function leftLongAgo(last: LastPlace, now: number): boolean {
  return now - last.at > hour || last.at > now + hour;
}

/** What decides where Foyer opens. */
export type Opening = {
  /** The page its address names. */
  asked: string | null;
  /** The entries this tab already had, when it's reloaded. */
  tab: Entry[] | null;
  last: LastPlace | null;
  now: number;
  today: Trail;
  wayTo: (id: string) => Trail | null;
};

/** The entries of the browser's history Foyer opens with: on the way to the page someone asks for,
 *  or else where they left it within the hour, and on Today after that. */
export function entriesAtOpening({ asked, tab, last, now, today, wayTo }: Opening): Entry[] {
  const left = last && !leftLongAgo(last, now) ? last : null;
  const shown = tab?.at(-1);
  if (shown && lastOf(shown.trail).id === asked) {
    const known = tab?.filter(({ trail }) => trail.every(({ id }) => wayTo(id)));
    return left && known?.length ? known : entriesTo(today);
  }
  const way = asked === null ? null : wayTo(asked);
  if (way) return entriesTo(way);
  return entriesTo(left?.trail.every(({ id }) => wayTo(id)) ? left.trail : today);
}
