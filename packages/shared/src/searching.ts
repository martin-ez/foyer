const fewestLetters = 2;

const mostLetters = 200;

/** What someone asked for: the words they typed, and those as `placeOfWords` looks for them. */
export type Asked = { words: string; folded: string };

/** What someone typed to search, without spare spaces, or null when it's too short to look for. */
export function askedIn(typed: string): Asked | null {
  const tidy = typed.trim().replace(/\s+/g, " ");
  const words = Array.from(tidy).slice(0, mostLetters).join("");
  const folded = foldWords(words);
  return folded.length < fewestLetters ? null : { words, folded };
}

/** Words without accents or capitals, and with straight quotes, since none of them makes a difference
 *  to a search. */
export function foldWords(words: string): string {
  const plain = words.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  return plain.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
}

/** Words on one line, as a search looks at them, so that it finds what goes from a line to the
 *  next. */
export function onOneLine(words: string): string {
  return words.replaceAll("\n", " ");
}

/** Where words say what was asked for, and how well: 0 at their start, 1 at the start of a later
 *  word, and 2 inside one. */
export type WordsPlace = { at: number; rank: number };

/** The best place where words say what was asked for, or null. Both come folded. What's asked with
 *  only two letters isn't looked for inside a word. */
export function placeOfWords(words: string, asked: string): WordsPlace | null {
  let inside: WordsPlace | null = null;
  for (let at = words.indexOf(asked); at >= 0; at = words.indexOf(asked, at + 1)) {
    if (at === 0) return { at, rank: 0 };
    if (!/[\p{L}\p{N}]/u.test(words.charAt(at - 1))) return { at, rank: 1 };
    inside ??= asked.length > fewestLetters ? { at, rank: 2 } : null;
  }
  return inside;
}

/** How well something matches when its document says the words, rather than its name, whose rank is
 *  the one `placeOfWords` gives, or one less for a space. */
export const inDocument = 3;

/** How a search found something. */
export type FoundBy = {
  /** How well its words match, lowest best, or null when they don't. */
  words: number | null;
  /** Its place among what the model picked, or null when it didn't. */
  picked: number | null;
  /** How close its meaning is, or less than 0 when it isn't close enough to show for that alone. */
  closeness: number;
  done: boolean;
  archived: boolean;
};

/** Puts everything a search found in one list, best first: names that hold the words, what the model
 *  picked, documents that say the words, then what's close enough. What's done comes after the rest,
 *  and what's archived last. Leaves out what isn't found in any of those ways. */
export function bestFirst<Found extends FoundBy>(found: readonly Found[]): Found[] {
  return found
    .flatMap((each) => {
      const place = placeInList(each);
      return place ? [{ each, place }] : [];
    })
    .sort((one, other) => {
      const at = one.place.findIndex((part, index) => part !== other.place[index]);
      return at < 0 ? 0 : (one.place[at] ?? 0) - (other.place[at] ?? 0);
    })
    .map(({ each }) => each);
}

function placeInList({ words, picked, closeness, done, archived }: FoundBy): number[] | null {
  const later = archived ? 2 : done ? 1 : 0;
  if (words !== null && words < inDocument) return [later, 0, words];
  if (picked !== null) return [later, 1, picked];
  if (words !== null) return [later, 2, words];
  return closeness >= 0 ? [later, 3, -closeness] : null;
}
