import {
  type Asked,
  askedIn,
  bestFirst,
  type FoundBy,
  foldWords,
  inDocument,
  onOneLine,
  placeOfWords,
} from "@foyer/shared";
import { SearchSource } from "@foyer/shared/gen/foyer/search/v1/search_pb";
import type { SearchIndex } from "./indexing";
import { type Models, meaningModel, Refused } from "./models";
import { type Page, pagesSeenBy } from "./pages";

/** How long a search waits for the models. What they haven't said by then is left out, so that the
 *  answer still reaches someone whose list waits for it. */
export const answersWithin = 1_400;

/** The most results a search returns. */
export const mostResults = 50;

/** What someone searches for. `withWords` also finds what says the words themselves. */
export type SearchFor = { typed: string; withWords: boolean };

/** Something a search found: its line that matches best, or an empty id for its title, what of it
 *  matches, and whether the model picked it. */
export type SearchFound = {
  itemId: string;
  lineId: string;
  source: SearchSource;
  picked: boolean;
};

/** What a search found, best first, however much it is, and whether it could go by what was typed
 *  means, which it can't when the models don't answer, or haven't gone through anything yet. */
export type Searching = { found: SearchFound[]; byMeaning: boolean };

/** What a search needs of the store it's in. */
export type Searched = { sql: SqlStorage; index: SearchIndex; models: Models };

/** Finds what a member can see that's close in meaning to what they typed, best first, and with
 *  `withWords` what says the words, all in one list. */
export async function searchFor(
  { sql, index, models }: Searched,
  memberId: string,
  { typed, withWords }: SearchFor,
): Promise<Searching> {
  const asked = askedIn(typed);
  if (!asked) return { found: [], byMeaning: false };
  const until = Date.now() + answersWithin;
  const inTime = <Value>(asking: Promise<Value>) => within(until - Date.now(), asking);
  const usual = index.usualMeaning;
  const meanings = usual && (await inTime(models.meaningsOfSearches([asked.words])));
  const meaning = meanings?.[0];
  if (!meaning && !withWords) return { found: [], byMeaning: false };

  const candidates = pagesSeenBy(sql, memberId).map((page) => candidateFrom(page, asked));
  if (usual && meaning) {
    measure(sql, candidates, unusualPartOf(meaning, usual));
    const offered = closestOf(candidates);
    const things = offered.map((candidate) => describe(candidate, asked));
    const picks = things.length > 0 && (await inTime(models.pick(asked.words, things)));
    for (const [index, place] of (picks || []).entries()) {
      const candidate = offered[place];
      if (candidate) candidate.picked = index;
    }
  }
  const found = bestFirst(candidates.map((candidate) => foundBy(candidate, withWords)));
  return {
    found: found.map(({ candidate }) => ({
      itemId: candidate.page.id,
      ...bestPlaceIn(candidate),
      picked: candidate.picked !== null,
    })),
    byMeaning: Boolean(meaning),
  };
}

type Candidate = {
  page: Page;
  words: { rank: number; lineId: string } | null;
  closest: Record<Meaningful, Close>;
  shows: Map<string, string>;
  picked: number | null;
};

type Meaningful = SearchSource.WORDS | SearchSource.PICTURE;

type Close = { closeness: number; lineId: string };

const cutoffs: Record<Meaningful, number> = {
  [SearchSource.WORDS]: 0.24,
  [SearchSource.PICTURE]: 0.18,
};

const usualPart = 0.8;

const offers = { all: 12, byWords: 6, lines: 4, letters: 300, pictures: 3, lettersInPicture: 150 };

const nothingClose: Close = { closeness: Number.NEGATIVE_INFINITY, lineId: "" };

function candidateFrom(page: Page, asked: Asked): Candidate {
  return {
    page,
    words: wordsMatchIn(page, asked),
    closest: { [SearchSource.WORDS]: nothingClose, [SearchSource.PICTURE]: nothingClose },
    shows: new Map(),
    picked: null,
  };
}

function wordsMatchIn({ title, isSpace, lines }: Page, { folded }: Asked): Candidate["words"] {
  const inTitle = placeOfWords(foldWords(title), folded);
  if (inTitle) return { rank: inTitle.rank - (isSpace ? 1 : 0), lineId: "" };
  const says = (words: string) => placeOfWords(foldWords(words), folded) !== null;
  const line = lines.find(({ words, inPicture }) => says(words) || says(onOneLine(inPicture)));
  return line ? { rank: inDocument, lineId: line.id } : null;
}

function unusualPartOf(meaning: Float32Array, usual: Float32Array): Float32Array {
  return meaning.map((value, index) => value - usualPart * (usual[index] ?? 0));
}

type PieceRow = {
  item_id: string;
  line_id: string;
  source: Meaningful;
  vector: ArrayBuffer;
  description: string;
};

function measure(sql: SqlStorage, candidates: readonly Candidate[], meant: Float32Array): void {
  const seen = new Map(candidates.map((candidate) => [candidate.page.id, candidate]));
  const pageWith = new Map(
    candidates.flatMap(({ page }) => page.lines.map(({ id }) => [id, page.id])),
  );
  const pieces = sql.exec<PieceRow>(
    "SELECT item_id, line_id, source, vector, description FROM search_pieces WHERE model = ?",
    meaningModel,
  );
  for (const { item_id, line_id, source, vector, description } of pieces) {
    const candidate = seen.get(item_id);
    if (!candidate || (line_id !== "" && pageWith.get(line_id) !== item_id)) continue;
    if (description !== "") candidate.shows.set(line_id, description);
    const closeness = closenessOf(meant, new Float32Array(vector)) - cutoffs[source];
    if (closeness > candidate.closest[source].closeness) {
      candidate.closest[source] = { closeness, lineId: line_id };
    }
  }
}

function closenessOf(one: Float32Array, other: Float32Array): number {
  if (one.length !== other.length) return Number.NEGATIVE_INFINITY;
  let sum = 0;
  for (let at = 0; at < one.length; at += 1) sum += (one[at] as number) * (other[at] as number);
  return sum;
}

function closestOf(candidates: readonly Candidate[]): Candidate[] {
  const byWords = candidates
    .flatMap((each) => (each.words ? [{ each, rank: each.words.rank }] : []))
    .sort(
      (one, other) =>
        one.rank - other.rank || Number(one.each.page.done) - Number(other.each.page.done),
    )
    .slice(0, offers.byWords)
    .map(({ each }) => each);
  const byMeaning = candidates
    .filter((each) => !byWords.includes(each) && Number.isFinite(closenessIn(each)))
    .sort((one, other) => closenessIn(other) - closenessIn(one));
  return [...byWords, ...byMeaning].slice(0, offers.all);
}

function closenessIn({ closest }: Candidate): number {
  return Math.max(...Object.values(closest).map(({ closeness }) => closeness));
}

function describe({ page, shows }: Candidate, { words }: Asked): string {
  const typed = new Set(eachWordOf(words));
  const lines = likestOf(
    page.lines.map(({ words, isHeading }) => (isHeading && words ? `# ${words}` : words)),
    typed,
  );
  const said = lines === "" ? page.title : `${page.title} — ${lines}`;
  const shown = page.lines
    .map(({ id, inPicture }) => {
      const says = cut(likestOf(inPicture.split("\n"), typed), offers.lettersInPicture);
      return [shows.get(id) ?? "", says && `It says: ${says}`].filter((part) => part).join(" ");
    })
    .filter((picture) => picture !== "")
    .slice(0, offers.pictures)
    .map((picture) => ` [picture: ${picture}]`);
  return [cut(said, offers.letters), ...shown].join("").replace(/[\r\n]/g, " ");
}

function likestOf(lines: readonly string[], typed: ReadonlySet<string>): string {
  const shared = (line: string) =>
    [...new Set(eachWordOf(line))].filter((word) => typed.has(word)).length;
  return lines
    .filter((line) => line.trim() !== "")
    .map((line) => ({ line, shared: shared(line) }))
    .sort((one, other) => other.shared - one.shared)
    .slice(0, offers.lines)
    .map(({ line }) => line)
    .join(" / ");
}

function cut(words: string, letters: number): string {
  return Array.from(words).slice(0, letters).join("");
}

function eachWordOf(words: string): string[] {
  return foldWords(words).match(/[\p{L}\p{N}]+/gu) ?? [];
}

function foundBy(candidate: Candidate, withWords: boolean): FoundBy & { candidate: Candidate } {
  const { page, words, picked } = candidate;
  return {
    candidate,
    words: withWords && words ? words.rank : null,
    picked,
    closeness: closenessIn(candidate),
    done: page.done,
    archived: page.archived,
  };
}

function bestPlaceIn({ words, closest }: Candidate): { lineId: string; source: SearchSource } {
  if (words) return { lineId: words.lineId, source: SearchSource.WORDS };
  const { [SearchSource.WORDS]: said, [SearchSource.PICTURE]: shown } = closest;
  return shown.closeness > said.closeness
    ? { lineId: shown.lineId, source: SearchSource.PICTURE }
    : { lineId: said.lineId, source: SearchSource.WORDS };
}

async function within<Value>(time: number, asking: Promise<Value>): Promise<Value | null> {
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    waiting = setTimeout(() => resolve(null), Math.max(time, 0));
  });
  try {
    return await Promise.race([asking, late]);
  } catch (error) {
    if (!(error instanceof Refused)) console.error(`A model didn't answer a search: ${error}`);
    return null;
  } finally {
    clearTimeout(waiting);
  }
}
