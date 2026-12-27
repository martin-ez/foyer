import { type ChangeValue, change } from "./actions";
import { newId } from "./id";
import type { ExplainedOnce, SolvedPuzzle } from "./puzzle";

/** Ticks a member's daily puzzle for the day it's of, with the board as they solved it and how many
 *  slides that took. */
export function solvePuzzle(
  itemId: string,
  day: string,
  { squares, slides }: SolvedPuzzle,
  today: string,
): ChangeValue {
  const solved = { squares, slides };
  const value = { tickId: newId(), itemId, occurrence: day, today, solved };
  return change({ case: "itemTick", value });
}

/** Notes that something about the daily puzzle was explained to its member, for it not to be again. */
export function explainOnce(itemId: string, name: ExplainedOnce): ChangeValue {
  return change({ case: "puzzleSetExplained", value: { itemId, name } });
}
