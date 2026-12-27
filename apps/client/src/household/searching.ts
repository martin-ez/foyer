import {
  askedIn,
  bestFirst,
  type FoundBy,
  foldWords,
  inDocument,
  onOneLine,
  placeOfWords,
  plainText,
  type WordsPlace,
} from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { SearchResult } from "@foyer/shared/gen/foyer/search/v1/search_pb";
import type { Finds, Found, Stretch } from "../frame/library";
import type { Store } from "../frame/store";
import { piecesOf, shownIn } from "../writing/words";
import { clock } from "./clock";
import { descriptionOver } from "./from-google";
import { linkedName, spaceName } from "./item-facts";
import type { Clock, HouseholdView } from "./view";

/** Something the household found by what it means, with its line or picture that matches best. */
export type FoundByMeaning = Pick<SearchResult, "itemId" | "lineId" | "picked">;

/** Searches the household for what someone typed, and has `findByMeaning` find what's close to its
 *  meaning, or gives null when that's too short to look for. */
export function searchFor(
  typed: string,
  view: Store<HouseholdView>,
  findByMeaning: (typed: string, signal: AbortSignal) => Promise<readonly FoundByMeaning[]>,
): Finds | null {
  if (!askedIn(typed)) return null;
  return {
    byWords: () => searchIn(view.get(), clock.get(), typed),
    withMeaning: async (signal) => {
      const byMeaning = await findByMeaning(typed, signal);
      return () => searchIn(view.get(), clock.get(), typed, byMeaning);
    },
  };
}

/** What has the words someone typed, in its pictures too, and what the household found by their
 *  meaning, best first, each page once, without the habits someone deleted. Accents and capitals make no difference to the words. What's
 *  done comes after the rest, and what's archived last. */
export function searchIn(
  view: HouseholdView,
  clock: Clock,
  typed: string,
  byMeaning: readonly FoundByMeaning[] = [],
): Found[] {
  const asked = askedIn(typed)?.folded;
  if (!asked) return [];
  const matches = matchesOfWords(view, asked);
  for (const [index, { itemId, lineId, picked }] of byMeaning.entries()) {
    const page = pageAt(view, itemId, lineId);
    const match = matches.get(page.id) ?? { page, words: null, picked: null, closeness: -1 };
    matches.set(page.id, {
      ...match,
      picked: picked ? index : null,
      closeness: byMeaning.length - index,
    });
  }
  const newestFirst = [...matches.values()]
    .filter(({ page }) => view.wayTo(page.id) && !view.item(page.id)?.habit?.endedAt)
    .sort((one, other) => (one.page.id > other.page.id ? -1 : 1))
    .map((match) => ({ ...match, ...stateOf(view, clock, match.page.id) }));
  return bestFirst(newestFirst).map(({ page }) => page);
}

type Match = Omit<FoundBy, "done" | "archived"> & { page: Found };

function matchesOfWords(view: HouseholdView, asked: string): Map<string, Match> {
  const matches = new Map<string, Match>();
  const add = (page: Found, words: number) => {
    matches.set(page.id, { page, words, picked: null, closeness: -1 });
  };
  for (const item of view.items) {
    const name = item.space ? spaceName(view, item.id) : item.title;
    const at = placeOfWords(foldedOf(item, name), asked);
    if (at) {
      add({ id: item.id, inName: stretchOf(name, at, asked) }, at.rank - (item.space ? 1 : 0));
    }
  }
  const inside = new Map<string, Line[]>();
  for (const line of view.rows.line.values()) {
    const words = wordsOf(view, line);
    const at = placeOfWords(foldedOf(line, words), asked);
    if (!at && !isInPicture(line, asked)) continue;
    if (at && line.budgetKind) add({ id: line.id, inName: stretchOf(words, at, asked) }, at.rank);
    else inside.set(line.parentId, [...(inside.get(line.parentId) ?? []), line]);
  }
  for (const [id, lines] of inside) {
    const line = firstOf(view, id, lines);
    const said =
      line && !matches.has(id) && saidIn([wordsOf(view, line), onOneLine(line.words)], asked);
    if (said) add({ id, line: { id: line.id, ...said } }, inDocument);
  }
  for (const { id, googleDescription } of view.items) {
    const description = googleDescription && !matches.has(id) && descriptionOver(view, id);
    const said = description && saidIn(description.split("\n"), asked);
    if (said) add({ id, line: { id: null, ...said } }, inDocument);
  }
  return matches;
}

function pageAt(view: HouseholdView, itemId: string, lineId: string): Found {
  const line = view.rows.line.get(lineId);
  if (line?.parentId !== itemId) return { id: itemId };
  if (line.budgetKind) return { id: lineId };
  const { words } = cutAround(wordsOf(view, line), { from: 0, to: 0 });
  return { id: itemId, line: { id: lineId, words } };
}

function stateOf(view: HouseholdView, clock: Clock, id: string) {
  const item = view.item(id);
  return {
    done: item !== undefined && view.tickNow(item, clock) !== null,
    archived: view.item(item?.spaceId ?? "")?.space?.archived ?? false,
  };
}

function firstOf(view: HouseholdView, pageId: string, lines: Line[]): Line | undefined {
  if (lines.length === 1) return lines[0];
  const ids = new Set(lines.map(({ id }) => id));
  const first = view.rowsIn(pageId).find(({ id }) => ids.has(id));
  return lines.find(({ id }) => id === first?.id) ?? lines[0];
}

function wordsOf(view: HouseholdView, { text }: Line): string {
  if (!text.includes("](")) return plainText(text);
  return shownIn(piecesOf(text, (id) => linkedName(view, id)));
}

function isInPicture(line: Line, asked: string): boolean {
  if (line.words === "") return false;
  return placeOfWords(foldedOf(line, onOneLine(line.words), foldedInPicture), asked) !== null;
}

type Folded = WeakMap<Item | Line, { words: string; folded: string }>;

const foldedInRow: Folded = new WeakMap();
const foldedInPicture: Folded = new WeakMap();

function foldedOf(row: Item | Line, words: string, folded = foldedInRow): string {
  const known = folded.get(row);
  if (known?.words === words) return known.folded;
  const now = { words, folded: foldWords(words) };
  folded.set(row, now);
  return now.folded;
}

function stretchOf(words: string, { at }: WordsPlace, asked: string): Stretch {
  return { from: placeBefore(words, at), to: placeBefore(words, at + asked.length) };
}

function placeBefore(words: string, foldedPlace: number): number {
  let [at, passed] = [0, 0];
  for (const letter of words) {
    const length = foldWords(letter).length;
    if (passed >= foldedPlace && length > 0) break;
    passed += length;
    at += letter.length;
  }
  return at;
}

const longBefore = 26;
const keptBefore = 14;
const longestShown = 84;

function saidIn(lines: string[], asked: string): { words: string; at: Stretch } | null {
  for (const words of lines) {
    const place = placeOfWords(foldWords(words), asked);
    if (place) return cutAround(words, stretchOf(words, place, asked));
  }
  return null;
}

function cutAround(words: string, { from, to }: Stretch): { words: string; at: Stretch } {
  const start = from > longBefore ? words.lastIndexOf(" ", from - keptBefore) + 1 : 0;
  const most = Math.max(start + longestShown, to);
  const lastGap = words.lastIndexOf(" ", most);
  const end = most >= words.length ? words.length : lastGap >= to ? lastGap : most;
  const [before, after] = [start > 0 ? "…" : "", end < words.length ? "…" : ""];
  const by = before.length - start;
  return {
    words: `${before}${words.slice(start, end)}${after}`,
    at: { from: from + by, to: to + by },
  };
}
