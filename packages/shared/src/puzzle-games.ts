import { blanketProblem, blanketTwists } from "./blanket";
import type { HandMeDownsSolved, PuzzleSolved } from "./gen/foyer/documents/v1/item_pb";
import { twistNames, untangledProblem } from "./puzzle";
import type { SpaceColour } from "./space-colour";

/** What the household calls its daily puzzles, which have no title of their own. */
export const puzzleName = "Daily puzzle";

/** The colour of every member's daily puzzle, which nobody can change. */
export const puzzleColour: SpaceColour = "plum";

/** What's explained once, the first time it's needed: how to play each game, and the twists of Yarn and
 *  of Blanket. */
export const explainedOnce = [
  "rules",
  ...twistNames,
  "hand-me-downs",
  "blanket",
  ...blanketTwists.map((twist) => `blanket-${twist}` as const),
] as const;

/** A name of what's explained once. */
export type ExplainedOnce = (typeof explainedOnce)[number];

/** Whether a name is of something that's explained once. */
export function isExplainedOnce(name: string): name is ExplainedOnce {
  return explainedOnce.some((known) => known === name);
}

/** A game of the daily puzzle. */
export type GameName = keyof typeof games;

/** What a solved day keeps of one game: the parts of its message that are the game's. */
export type SolvedGame = Partial<Omit<PuzzleSolved, "$typeName">>;

const games = {
  yarn: {
    solvedIn: ({ squares, slides }) =>
      squares !== "" || slides !== 0 ? { squares, slides } : null,
    problem: untangledProblem,
  },
  "hand-me-downs": {
    solvedIn: ({ handMeDowns }) => (handMeDowns ? { handMeDowns } : null),
    problem: ({ handMeDowns }) => (handMeDowns ? handedDownProblem(handMeDowns) : null),
  },
  blanket: {
    solvedIn: ({ blanket }) => (blanket ? { blanket } : null),
    problem: ({ blanket }) => (blanket ? blanketProblem(blanket) : null),
  },
} satisfies Record<string, GameRules>;

type GameRules = {
  solvedIn: (solved: PuzzleSolved) => SolvedGame | null;
  problem: (solved: PuzzleSolved) => string | null;
};

const gameNames = Object.keys(games) as GameName[];

/** The games a day's tick says were solved. */
export function gamesSolved(solved: PuzzleSolved): GameName[] {
  return gameNames.filter((name) => games[name].solvedIn(solved) !== null);
}

/** Why a game can't be kept as solved, or null when it can. It has to come by itself. */
export function solvedProblem(solved: PuzzleSolved): string | null {
  const [game, another] = gamesSolved(solved);
  if (!game || another) return "The daily puzzle is solved one game at a time.";
  return games[game].problem(solved);
}

/** What was solved in a day once a game is added to it, or `already` itself when that has the game,
 *  as the first answer to a game stays. */
export function withSolved(already: PuzzleSolved, added: PuzzleSolved): PuzzleSolved {
  const known = gamesSolved(already);
  const others = gamesSolved(added).filter((name) => !known.includes(name));
  if (others.length === 0) return already;
  return Object.assign({ ...already }, ...others.map((name) => games[name].solvedIn(added)));
}

function handedDownProblem({ letters, places }: HandMeDownsSolved): string | null {
  const isKept = /^\d{3,5}$/.test(letters) && /^\d{3,5}$/.test(places);
  return isKept && letters.length === places.length
    ? null
    : "The letters of a solved Hand-me-downs and their places are 3 to 5 digits, as many of each.";
}
