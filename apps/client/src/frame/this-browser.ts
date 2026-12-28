import type { Browser } from "./browser";
import type { Entry } from "./browser-history";
import { keptIn } from "./kept";
import { followSight } from "./sight";

type Shown = { address: string; at: number | null };

let entries: Shown[] = [{ address: "/", at: null }];
let index = 0;
let keptEntries: Entry[] | null = null;
let tellPopped = (_: boolean) => {};

function now(): Shown {
  return entries[index] as Shown;
}

/** What stands for a browser in the iPad's app: a history of its own, for as long as it's open. */
export const thisBrowser: Browser = {
  pathname: () => now().address,
  at: () => now().at,
  push: (at, address) => {
    entries = [...entries.slice(0, index + 1), { address, at }];
    index += 1;
  },
  replace: (at, address) => {
    entries[index] = { address, at };
  },
  go: (by) => {
    setTimeout(() => {
      index = Math.max(0, Math.min(entries.length - 1, index + by));
      tellPopped(false);
    });
  },
  whenPopped: (popped) => {
    tellPopped = popped;
  },
  whenSeen: ({ left, back }) => {
    followSight((inSight) => (inSight ? back() : left()));
  },
  entries: {
    read: () => keptEntries,
    write: (kept) => {
      keptEntries = kept;
    },
  },
  lastPlace: keptIn(() => localStorage, "foyer-last-place"),
  openedLately: keptIn(() => localStorage, "foyer-opened-lately"),
  madePuzzles: keptIn(() => localStorage, "foyer-puzzles"),
  halfwayPuzzles: keptIn(() => localStorage, "foyer-puzzle-halfway"),
  now: () => Date.now(),
};
