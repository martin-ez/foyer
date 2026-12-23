import { plainText } from "@foyer/shared/documents";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { Found, Stretch } from "../frame/library";
import { piecesOf, shownIn } from "../writing/words";
import { descriptionOver } from "./from-google";
import { linkedName, spaceName } from "./item-facts";
import type { Clock, HouseholdView } from "./view";

/** The fewest letters search looks for. */
export const fewestLetters = 2;

/** What has the words someone typed, the best first: those whose names start with them, then those
 *  with them further on, and then those that say them inside. What's done comes after that, and
 *  what's archived last. Accents and capitals make no difference. */
export function searchIn(view: HouseholdView, clock: Clock, typed: string): Found[] {
  const asked = fold(typed.trim().replace(/\s+/g, " "));
  if (asked.length < fewestLetters) return [];
  const found: Ranked[] = [];
  const add = (each: Found, rank: number) => {
    found.push({ ...each, rank: rank + later(view, clock, each) });
  };
  for (const item of view.items) {
    const name = item.space ? spaceName(view, item.id) : item.title;
    const at = placeIn(foldedOf(item, name), asked);
    if (at && view.wayTo(item.id)) {
      add({ id: item.id, inName: stretchOf(name, at, asked) }, at.rank - (item.space ? 1 : 0));
    }
    const description = item.googleDescription && descriptionOver(view, item.id);
    const said = description && saidIn(description.split("\n"), asked);
    if (said && view.wayTo(item.id)) add({ id: item.id, line: { id: null, ...said } }, inWords);
  }
  const pages = new Map<string, { id: string; words: string }[]>();
  for (const line of view.rows.line.values()) {
    const words = wordsOf(view, line);
    const at = placeIn(foldedOf(line, words), asked);
    if (!at) continue;
    if (line.budgetKind) {
      if (view.wayTo(line.id)) add({ id: line.id, inName: stretchOf(words, at, asked) }, at.rank);
    } else pages.set(line.parentId, [...(pages.get(line.parentId) ?? []), { id: line.id, words }]);
  }
  for (const [id, lines] of pages) {
    if (!view.wayTo(id)) continue;
    inOrder(view, id, lines).forEach((line, index) => {
      const said = saidIn([line.words], asked);
      if (said) add({ id, line: { id: line.id, ...said } }, index === 0 ? inWords : inMoreWords);
    });
  }
  return found
    .sort((one, other) => one.rank - other.rank || (one.id > other.id ? -1 : 1))
    .map(({ rank, ...each }) => each);
}

type Ranked = Found & { rank: number };

const inWords = 3;
const inMoreWords = 4;
const whenDone = 5;
const whenArchived = 9;

function later(view: HouseholdView, clock: Clock, { id }: Found): number {
  const item = view.item(id);
  if (!item) return 0;
  if (view.item(item.spaceId)?.space?.archived) return whenArchived;
  const occurrence = item.task ? view.occurrenceOf(item, clock) : "";
  const isDone = item.task && view.ticksOf(id).some((tick) => tick.occurrence === occurrence);
  return isDone ? whenDone : 0;
}

function inOrder<Row extends { id: string }>(view: HouseholdView, pageId: string, lines: Row[]) {
  if (lines.length === 1) return lines;
  const places = new Map(view.rowsIn(pageId).map(({ id }, index) => [id, index]));
  const placeOf = ({ id }: Row) => places.get(id) ?? places.size;
  return lines.sort((one, other) => placeOf(one) - placeOf(other));
}

function wordsOf(view: HouseholdView, { text }: Line): string {
  if (!text.includes("](")) return plainText(text);
  return shownIn(piecesOf(text, (id) => linkedName(view, id)));
}

const folded = new WeakMap<Item | Line, { words: string; folded: string }>();

function foldedOf(row: Item | Line, words: string): string {
  const known = folded.get(row);
  if (known?.words === words) return known.folded;
  const now = { words, folded: fold(words) };
  folded.set(row, now);
  return now.folded;
}

function fold(words: string): string {
  return words.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

type Place = { at: number; rank: number };

function placeIn(words: string, asked: string): Place | null {
  let inside: Place | null = null;
  for (let at = words.indexOf(asked); at >= 0; at = words.indexOf(asked, at + 1)) {
    if (at === 0) return { at, rank: 0 };
    if (!/[\p{L}\p{N}]/u.test(words.charAt(at - 1))) return { at, rank: 1 };
    inside ??= asked.length > fewestLetters ? { at, rank: 2 } : null;
  }
  return inside;
}

function stretchOf(words: string, { at }: Place, asked: string): Stretch {
  return { from: placeBefore(words, at), to: placeBefore(words, at + asked.length) };
}

function placeBefore(words: string, foldedPlace: number): number {
  let [at, passed] = [0, 0];
  for (const letter of words) {
    const length = fold(letter).length;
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
    const place = placeIn(fold(words), asked);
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
