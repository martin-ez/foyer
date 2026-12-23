import type { Page } from "./pages";

const [inWords, inMoreWords] = [3, 4];

/** How well a page's words match what was typed, as the app's search ranks them: 0 to 2 in the
 *  title, 3 or 4 inside, or null without a match. */
export function wordRank(page: Page, typed: string): number | null {
  const asked = fold(typed.trim().replace(/\s+/g, " "));
  if (asked.length < 2) return null;
  const inTitle = placeIn(fold(page.title), asked);
  if (inTitle !== null) return page.isSpace ? inTitle - 1 : inTitle;
  const at = page.lines.filter(({ words }) => placeIn(fold(words), asked) !== null).length;
  if (at === 0) return null;
  return at === 1 ? inWords : inMoreWords;
}

function fold(words: string): string {
  return words.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function placeIn(words: string, asked: string): number | null {
  let inside: number | null = null;
  for (let at = words.indexOf(asked); at >= 0; at = words.indexOf(asked, at + 1)) {
    if (at === 0) return 0;
    if (!/[\p{L}\p{N}]/u.test(words.charAt(at - 1))) return 1;
    if (asked.length > 2) inside = 2;
  }
  return inside;
}

/** Below these, nothing shows. Starting points, until the figures settle them. */
export const cutoffs = { words: 0.2, picture: 0.18 };

const apart = 0.1;
const forWords = 0.5;

/** Where something found goes in the one list, lowest first, or null when it isn't close enough. */
export function placeOf(found: {
  words: number;
  picture: number;
  rank: number | null;
  done: boolean;
  archived: boolean;
}): number | null {
  const strength = Math.max(
    (found.words - cutoffs.words) / apart,
    (found.picture - cutoffs.picture) / apart,
  );
  if (strength < 0 && found.rank === null) return null;
  const later = found.archived ? 200 : found.done ? 100 : 0;
  if (found.rank !== null && found.rank < inWords) return later + found.rank;
  const bonus = found.rank === null ? 0 : forWords;
  return later + 10 - Math.max(strength, 0) - bonus;
}
