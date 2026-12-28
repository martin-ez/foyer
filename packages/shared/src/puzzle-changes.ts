import { create } from "@bufbuild/protobuf";
import { type ChangeValue, change } from "./actions";
import { PuzzleSolvedSchema } from "./gen/foyer/documents/v1/item_pb";
import { newId } from "./id";
import type { ExplainedOnce, SolvedGame } from "./puzzle-games";

/** Ticks a member's daily puzzle for the day it's of, with one game as they solved it. */
export function solvePuzzle(
  itemId: string,
  day: string,
  game: SolvedGame,
  today: string,
): ChangeValue {
  const solved = create(PuzzleSolvedSchema, game);
  const value = { tickId: newId(), itemId, occurrence: day, today, solved };
  return change({ case: "itemTick", value });
}

/** Notes that something about the daily puzzle was explained to its member, for it not to be again. */
export function explainOnce(itemId: string, name: ExplainedOnce): ChangeValue {
  return change({ case: "puzzleSetExplained", value: { itemId, name } });
}
