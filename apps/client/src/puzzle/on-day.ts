import { type GameName, gamesSolved } from "@foyer/shared";
import type { PuzzleSolved } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { HouseholdView } from "../household/view";
import type { Game } from "./game";

/** How far a member is with a game's puzzle of a day: one of today they haven't touched, one left
 *  halfway on this device, one they solved, or one of a day that's over, which they didn't. */
export type HowFar = "new" | "started" | "solved" | "missed";

/** What the tick of the daily puzzle `puzzleId` says was solved on a day, or null without one. */
export function solvedOn(view: HouseholdView, puzzleId: string, day: string): PuzzleSolved | null {
  return view.ticksOf(puzzleId).find(({ occurrence }) => occurrence === day)?.solved ?? null;
}

/** Whether a game is among those solved in a day. */
export function isAmong(solved: PuzzleSolved | null, id: GameName): boolean {
  return solved !== null && gamesSolved(solved).includes(id);
}

/** How far a member is with a game, from whether it's solved, whether its day `isOver` and whether
 *  it's left halfway. */
export function howFar({
  isSolved,
  isOver,
  isLeft,
}: {
  isSolved: boolean;
  isOver: boolean;
  isLeft: boolean;
}): HowFar {
  if (isSolved) return "solved";
  if (isOver) return "missed";
  return isLeft ? "started" : "new";
}

/** What a game's row says under its name. */
export function rowWords({ asks }: Pick<Game, "asks">, far: HowFar): string {
  return { new: asks, started: "Started", solved: "Solved", missed: "Not solved" }[far];
}
