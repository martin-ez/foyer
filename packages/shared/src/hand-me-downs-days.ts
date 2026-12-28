import {
  type HandMeDowns,
  type PuzzleLanguage,
  type WordBoardName,
  wordBoard,
} from "./hand-me-downs";
import { type Below, randomNumbersFrom, shuffled, weekOf } from "./puzzle-seed";

/** The words of a language, each list with white space between its words: the most used, which puzzles
 *  are made of, those a puzzle has no second answer among either, and the other real ones. */
export type WordLists = { common: string; fairlyCommon: string; rare: string };

/** Which board the puzzle of a day has and which language it's in, which are known before it's made. */
export function handMeDownsKindOf(day: string): { board: WordBoardName; language: PuzzleLanguage } {
  const { board } = asked(day);
  return { board, language: randomNumbersFrom(`language ${day}`)(10) === 0 ? "es" : "en" };
}

/** Makes the puzzle of a day, such as "2026-12-28", in small steps, the last of which gives it. The day
 *  alone decides it. It has exactly one answer among the common and fairly common words, and its
 *  hardness, which its weekday sets, is how many partly finished boards a search for it meets. */
export function* makeHandMeDownsOf(
  day: string,
  lists: WordLists,
  language = handMeDownsKindOf(day).language,
): Generator<undefined, HandMeDowns> {
  const { board, hardness } = asked(day);
  const below = randomNumbersFrom(`${language} ${day}`);
  const common = wordsIn(lists.common);
  yield;
  const known = new KnownWords([...common, ...wordsIn(lists.fairlyCommon)]);
  yield;
  const starters = yield* wordsWithATurnOn(day, common);
  const spots = yield* spotsOn(board, starters, new Set(common), known);
  for (;;) {
    const drawn = yield* drawWords(spots, below);
    if (!drawn || !isVaried(drawn)) continue;
    const words = drawn.map(({ word }) => word);
    if (!(yield* hasOneAnswerAsHardAs(spots, words, known, hardness))) continue;
    const becomes = yield* realWordsOf(board, words, lists);
    return { board, language, words, becomes };
  }
}

/** The puzzle of a day, made all at once. */
export function handMeDownsOf(
  day: string,
  lists: WordLists,
  language?: PuzzleLanguage,
): HandMeDowns {
  const making = makeHandMeDownsOf(day, lists, language);
  for (;;) {
    const { done, value } = making.next();
    if (done) return value;
  }
}

function asked(day: string) {
  const { week, weekday } = weekOf(day);
  const { boards, hardness } = weekdays[weekday] as WeekdayPuzzle;
  return { board: boards[week % boards.length] as WordBoardName, hardness };
}

type Range = readonly [least: number, most: number];

type WeekdayPuzzle = { boards: readonly WordBoardName[]; hardness: Range };

const weekdays: readonly WeekdayPuzzle[] = [
  { boards: ["line of four"], hardness: [5, 9] },
  { boards: ["ring of three", "diamond"], hardness: [8, 13] },
  { boards: ["line of five", "two families joining"], hardness: [10, 17] },
  { boards: ["ring of four"], hardness: [13, 22] },
  { boards: ["meeting in the middle", "out from the middle"], hardness: [15, 26] },
  { boards: ["family tree"], hardness: [18, 34] },
  { boards: ["ring of five"], hardness: [21, 40] },
];

type SortedLetters = string;

type Change = { gets: SortedLetters; gives: SortedLetters; becomes: string };

type Spot = { comes: number[]; leaves: number[]; starters: Starter[] };

type Starter = { word: string; changes: Change[] };

type Drawn = { word: string; becomes: string };

const readAtOnce = 100;

function wordsIn(list: string): string[] {
  return list.trim().split(/\s+/);
}

const daysBetweenTurns = 8;
const weeksOfTheSameTurn = 8;

function* wordsWithATurnOn(day: string, common: readonly string[]): Generator<undefined, string[]> {
  const { week, weekday } = weekOf(day);
  const today = week * 7 + weekday;
  const period = Math.floor(week / weeksOfTheSameTurn);
  const daysIn = today - period * weeksOfTheSameTurn * 7;
  const starters: string[] = [];
  for (const [index, word] of common.entries()) {
    if (index % readAtOnce === 0) yield;
    if (turnOf(word, period) !== today % daysBetweenTurns) continue;
    const daysSince = (today - turnOf(word, period - 1)) % daysBetweenTurns;
    const cameWithinAWeek = daysSince > daysIn && daysSince < 7;
    if (cameWithinAWeek) continue;
    starters.push(word);
  }
  return starters;
}

function turnOf(word: string, period: number): number {
  return randomNumbersFrom(`${word} ${period}`)(daysBetweenTurns);
}

function* spotsOn(
  board: WordBoardName,
  starters: readonly string[],
  common: ReadonlySet<string>,
  known: KnownWords,
): Generator<undefined, Spot[]> {
  const { rows, arrows } = wordBoard(board);
  const spots: Spot[] = [];
  for (const word of rows.flat()) {
    const comes = arrows.flatMap(({ to }, arrow) => (to === word ? [arrow] : []));
    const leaves = arrows.flatMap(({ from }, arrow) => (from === word ? [arrow] : []));
    const isBeside = rows.some((row) => row.length > 1 && row.includes(word));
    const lengths = isBeside || comes.length > 1 ? [4] : leaves.length > 1 ? [5, 6, 7] : [4, 5];
    const can: Starter[] = [];
    for (const [index, starter] of starters.entries()) {
      if (index % readAtOnce === 0) yield;
      if (!lengths.includes(starter.length)) continue;
      const all = yield* known.changesOf(starter, comes.length, leaves.length);
      const changes = all.filter(
        (change) => common.has(change.becomes) && isInteresting(starter, change),
      );
      if (changes.length > 0) can.push({ word: starter, changes });
    }
    spots[word] = { comes, leaves, starters: can };
  }
  return spots;
}

function isInteresting(word: string, { gets, gives, becomes }: Change): boolean {
  if ([...gets].some((letter) => gives.includes(letter))) return false;
  if (gets[0] === gets[1] && gets.length > 1) return false;
  if (gives[0] === gives[1] && gives.length > 1) return false;
  const isLonger = gives === "" && becomes.startsWith(word) && (gets.length > 1 || gets === "s");
  const isShorter = gets === "" && gives.includes("s") && word.endsWith("s");
  return !isLonger && !isShorter;
}

function* drawWords(spots: readonly Spot[], below: Below): Generator<undefined, Drawn[] | null> {
  const carried: (string | undefined)[] = [];
  const drawn: Drawn[] = [];
  for (const at of drawOrder(spots, below)) {
    yield;
    const { comes, leaves, starters } = spots[at] as Spot;
    const fitting = starters.flatMap(({ word, changes }) => {
      const fit = changes.filter(
        ({ gets, gives }) => fits(gets, comes, carried) && fits(gives, leaves, carried),
      );
      return fit.length > 0 ? [{ word, changes: fit }] : [];
    });
    if (fitting.length === 0) return null;
    const { word, changes } = fitting[below(fitting.length)] as Starter;
    const { gets, gives, becomes } = changes[below(changes.length)] as Change;
    carry(gets, comes, carried, below);
    carry(gives, leaves, carried, below);
    drawn[at] = { word, becomes };
  }
  return new Set(carried).size === carried.length ? drawn : null;
}

function drawOrder(spots: readonly Spot[], below: Below): number[] {
  const arrowsOf = ({ comes, leaves }: Spot) => [...comes, ...leaves];
  const order = [below(spots.length)];
  while (order.length < spots.length) {
    const reached = new Set(order.flatMap((at) => arrowsOf(spots[at] as Spot)));
    const next = spots.flatMap((spot, at) =>
      !order.includes(at) && arrowsOf(spot).some((arrow) => reached.has(arrow)) ? [at] : [],
    );
    order.push(next[below(next.length)] as number);
  }
  return order;
}

function fits(
  letters: string,
  arrows: readonly number[],
  carried: readonly (string | undefined)[],
): boolean {
  return inEveryOrder(letters).some((order) => fitsInOrder(order, arrows, carried));
}

function fitsInOrder(
  letters: string,
  arrows: readonly number[],
  carried: readonly (string | undefined)[],
): boolean {
  return arrows.every((arrow, index) => (carried[arrow] ?? letters[index]) === letters[index]);
}

function carry(
  letters: string,
  arrows: readonly number[],
  carried: (string | undefined)[],
  below: Below,
) {
  const orders = inEveryOrder(letters).filter((order) => fitsInOrder(order, arrows, carried));
  const order = shuffled(orders, below)[0] as string;
  arrows.forEach((arrow, index) => {
    carried[arrow] = order[index];
  });
}

function inEveryOrder(letters: string): string[] {
  const [one, other] = letters;
  return other === undefined || one === other ? [letters] : [letters, `${other}${one}`];
}

function isVaried(drawn: readonly Drawn[]): boolean {
  const all = drawn.flatMap(({ word, becomes }) => [word, becomes]);
  const onlySwapALetter = drawn.filter(({ word, becomes }) => {
    if (word.length !== becomes.length) return false;
    return [...word].filter((letter, index) => letter !== becomes[index]).length === 1;
  });
  return new Set(all).size === all.length && onlySwapALetter.length <= 2;
}

function* hasOneAnswerAsHardAs(
  spots: readonly Spot[],
  words: readonly string[],
  known: KnownWords,
  [least, most]: Range,
): Generator<undefined, boolean> {
  const choices: { arrows: number[]; ways: [letters: string, times: number][] }[] = [];
  for (const [at, word] of words.entries()) {
    const { comes, leaves } = spots[at] as Spot;
    const ways = new Map<string, number>();
    const changes = yield* known.changesOf(word, comes.length, leaves.length);
    for (const { gets, gives } of changes) {
      for (const come of inEveryOrder(gets)) {
        for (const leave of inEveryOrder(gives)) {
          ways.set(come + leave, (ways.get(come + leave) ?? 0) + 1);
        }
      }
    }
    choices.push({ arrows: [...comes, ...leaves], ways: [...ways] });
    yield;
  }
  choices.sort((one, other) => one.ways.length - other.ways.length);
  const carried: (string | undefined)[] = [];
  let [answers, met] = [0, 0];
  const lookFrom = (index: number, times: number) => {
    const choice = choices[index];
    if (!choice) answers += times;
    if (!choice || answers > 1 || met > most) return;
    const { arrows, ways } = choice;
    const before = arrows.map((arrow) => carried[arrow]);
    for (const [letters, count] of ways) {
      if (!fitsInOrder(letters, arrows, carried)) continue;
      met++;
      arrows.forEach((arrow, at) => {
        carried[arrow] = letters[at];
      });
      lookFrom(index + 1, times * count);
      arrows.forEach((arrow, at) => {
        carried[arrow] = before[at];
      });
    }
  };
  lookFrom(0, 1);
  return answers === 1 && met >= least && met <= most;
}

function* realWordsOf(
  board: WordBoardName,
  words: readonly string[],
  lists: WordLists,
): Generator<undefined, string[][]> {
  const { arrows } = wordBoard(board);
  const possible = words.map((word, at) => {
    const leaves = arrows.filter(({ from }) => from === at).length;
    let all = lettersOut(word, leaves).map(({ rest }) => rest);
    for (const { from, to } of arrows) {
      if (to !== at) continue;
      const letters = [...(words[from] as string)];
      all = all.flatMap((rest) =>
        letters.flatMap((letter) =>
          Array.from(
            { length: rest.length + 1 },
            (_, place) => rest.slice(0, place) + letter + rest.slice(place),
          ),
        ),
      );
    }
    return new Set(all.filter((one) => one !== word));
  });
  const real: string[][] = words.map(() => []);
  for (const list of [lists.common, lists.fairlyCommon, lists.rare]) {
    yield;
    for (const word of wordsIn(list)) {
      possible.forEach((could, at) => {
        if (could.has(word)) real[at]?.push(word);
      });
    }
  }
  return real;
}

class KnownWords {
  readonly #words: readonly string[];
  readonly #byRest = new Map<string, Map<string, { letters: string; word: string }[]>>();

  constructor(words: readonly string[]) {
    this.#words = words;
  }

  *changesOf(word: string, gets: number, gives: number): Generator<undefined, Change[]> {
    const byRest = yield* this.#without(word.length + gets - gives, gets);
    const changes = new Map<string, Change>();
    for (const { letters: given, rest } of lettersOut(word, gives)) {
      for (const { letters: got, word: becomes } of byRest.get(rest) ?? []) {
        if (becomes === word) continue;
        changes.set(`${got} ${given} ${becomes}`, { gets: got, gives: given, becomes });
      }
    }
    return [...changes.values()];
  }

  *#without(length: number, count: number) {
    const key = `${length} ${count}`;
    const found = this.#byRest.get(key);
    if (found) return found;
    const byRest = new Map<string, { letters: string; word: string }[]>();
    for (const [index, word] of this.#words.entries()) {
      if (index % readAtOnce === 0) yield;
      if (word.length !== length) continue;
      for (const { letters, rest } of lettersOut(word, count)) {
        const others = byRest.get(rest);
        if (others) others.push({ letters, word });
        else byRest.set(rest, [{ letters, word }]);
      }
    }
    this.#byRest.set(key, byRest);
    return byRest;
  }
}

function lettersOut(word: string, count: number): { letters: SortedLetters; rest: string }[] {
  let ways = new Map([["", { letters: "", rest: word }]]);
  for (let taken = 0; taken < count; taken++) {
    const next: typeof ways = new Map();
    for (const { letters, rest } of ways.values()) {
      for (let at = 0; at < rest.length; at++) {
        const all = [...letters, rest[at]].sort().join("");
        const left = rest.slice(0, at) + rest.slice(at + 1);
        next.set(`${all} ${left}`, { letters: all, rest: left });
      }
    }
    ways = next;
  }
  return [...ways.values()];
}
