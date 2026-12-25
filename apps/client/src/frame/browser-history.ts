import { keyOf, type Trail, upTo } from "./trail";

/** One entry of the browser's history: the way to the page it shows, and how many things, such as
 *  the menu, are open over that page. */
export type Entry = { trail: Trail; layers: number };

/** What to ask of the browser next, so its history says what's open. */
export type HistoryChange =
  | { go: number }
  | { push: Entry; at: number }
  | { replace: Entry; at: number };

/** The next change that takes the browser from the last of `entries` to the last of `wanted`, with
 *  the same entries before it, or null when it's there. */
export function nextChange(entries: Entry[], wanted: Entry[]): HistoryChange | null {
  const at = entries.length - 1;
  const different = wanted.findIndex((entry, index) => !sameEntry(entry, entries[index]));
  const next = different < 0 ? undefined : wanted[different];
  if (!next) return wanted.length > at ? null : { go: wanted.length - 1 - at };
  if (different > at) return { push: next, at: different };
  return different === at ? { replace: next, at } : { go: different - at };
}

/** The entries once someone opened `trail`: a new one after the ones of the pages before. */
export function entriesOpening(entries: Entry[], trail: Trail): Entry[] {
  return [...pagesOf(entries), { trail, layers: 0 }];
}

/** The entries once someone went to `trail` from elsewhere, such as from search: one for each page
 *  of it, so that the browser's Back goes up it a page at a time and then to where they were. */
export function entriesGoingTo(entries: Entry[], trail: Trail): Entry[] {
  return [...pagesOf(entries), ...entriesTo(trail)];
}

/** The entries once someone went up to `trail`: those until the last one that showed it, or, when
 *  none did, with it in place of the page they left. */
export function entriesGoingUp(entries: Entry[], trail: Trail): Entry[] {
  const pages = pagesOf(entries);
  const shown = pages.findLastIndex((entry) => keyOf(entry.trail) === keyOf(trail));
  return shown < 0 ? [...pages.slice(0, -1), { trail, layers: 0 }] : pages.slice(0, shown + 1);
}

/** The entries once the page someone is on turned into the one `trail` ends on, which takes its
 *  place. */
export function entriesTurning(entries: Entry[], trail: Trail): Entry[] {
  return [...pagesOf(entries).slice(0, -1), { trail, layers: 0 }];
}

/** The entries once a page of `trail` that was open was opened again from another row: those on the
 *  way to `trail` go by its rows, so that the browser's Back doesn't bring the old one back. */
export function entriesReopening(entries: Entry[], trail: Trail): Entry[] {
  return entries.map((entry) => {
    const way = upTo(trail, entry.trail.length - 1);
    return keyOf(way) === keyOf(entry.trail) ? { ...entry, trail: way } : entry;
  });
}

/** The entries with `layers` things open over the last page, one for each, so that the browser's
 *  Back closes them one at a time. */
export function entriesWithLayers(entries: Entry[], layers: number): Entry[] {
  const pages = pagesOf(entries);
  const last = pages.at(-1);
  if (!last) return pages;
  const over = Array.from({ length: layers }, (_, index) => ({ ...last, layers: index + 1 }));
  return [...pages, ...over];
}

/** The entries for a trail nobody has walked in this tab, one for each page of it, so that the
 *  browser's Back goes up it a page at a time. */
export function entriesTo(trail: Trail): Entry[] {
  const [first, ...rest] = trail;
  return trail.map((_, index) => ({ trail: [first, ...rest.slice(0, index)], layers: 0 }));
}

function pagesOf(entries: Entry[]): Entry[] {
  return entries.filter(({ layers }) => layers === 0);
}

function sameEntry(entry: Entry, other: Entry | undefined): boolean {
  return (
    other !== undefined &&
    entry.layers === other.layers &&
    keyOf(entry.trail) === keyOf(other.trail)
  );
}
