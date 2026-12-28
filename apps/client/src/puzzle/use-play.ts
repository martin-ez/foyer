import { type SolvedGame, solvePuzzle } from "@foyer/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { movesAreInstant } from "../design/reduced-motion";
import { puzzleWaits } from "../design/tokens";
import { messages } from "../frame/messages";
import { useStore } from "../frame/store";
import { showQuiltDay } from "../habits/quilt-at";
import { clock } from "../household/clock";
import { useHousehold, useView } from "../household/household-context";
import type { Game, Play } from "./game";
import { madeKey } from "./made-puzzles";
import { isAmong, solvedOn } from "./on-day";
import { halfway, madePuzzles } from "./on-this-device";

/** A game's puzzle of a day, or null until this device has made it. */
export function usePuzzleOf(game: Game, day: string): unknown {
  const made = useStore(madePuzzles.made).get(madeKey(game, day));
  const last = useRef<{ day: string; puzzle: unknown } | null>(null);
  if (made) last.current = { day, puzzle: made };
  const puzzle = last.current?.day === day ? last.current.puzzle : null;
  const isMissing = puzzle === null;
  useEffect(() => (isMissing ? madePuzzles.want(game, day) : undefined), [game, day, isMissing]);
  return puzzle;
}

/** A game's puzzle of a day as its page shows it. */
export type PlayOfDay = {
  /** What someone plays, or null until its puzzle is made. */
  play: Play | null;
  /** How it was solved, once its last move has settled. */
  solved: SolvedGame | null;
  /** Whether it was solved here, while the page was open. */
  isNew: boolean;
};

/** A member's puzzle of a day, which goes on from what this device kept of it. The move that solves
 *  it ticks the day once it has settled, also when they leave the page meanwhile. `beforeEnd` is
 *  called right before the page shows it solved. */
export function usePlayOf(
  id: string,
  {
    game,
    day,
    puzzle,
    isPlayed,
    beforeEnd,
  }: {
    game: Game;
    day: string;
    puzzle: unknown;
    isPlayed: boolean;
    beforeEnd: () => void;
  },
): PlayOfDay {
  const household = useHousehold();
  const [ending, setEnding] = useState<{ day: string; isOver: boolean } | null>(null);
  const ticked = useView((view) => {
    const solved = solvedOn(view, id, day);
    return isAmong(solved, game.id) ? solved : null;
  });
  const latest = useRef(beforeEnd);
  latest.current = beforeEnd;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const play = useMemo(() => {
    if (!puzzle) return null;
    const of = { memberId: household.memberId, day };
    const started: Play = game.play(puzzle, halfway.leftOf(game, puzzle, of), {
      left: (left) => halfway.keep(game, of, left),
      solved: (answer) => {
        setEnding({ day, isOver: false });
        messages.speak(game.solvedWords(answer, day));
        const settled = movesAreInstant() ? 0 : started.settlesIn;
        const tick = () => {
          showQuiltDay();
          household.make(solvePuzzle(id, day, answer, clock.get().today));
        };
        setTimeout(tick, settled);
        const end = () => {
          latest.current();
          setEnding({ day, isOver: true });
        };
        timer.current = setTimeout(end, settled === 0 ? 0 : settled + puzzleWaits.solved);
      },
      say: (words) => messages.speak(words),
    });
    return started;
  }, [game, puzzle, day, household, id]);
  const isEnding = ending?.day === day && !ending.isOver;
  const goesOn = ticked === null && isPlayed;
  useEffect(() => {
    if (goesOn) play?.look();
  }, [play, goesOn]);
  return {
    play,
    solved: isEnding ? null : ticked,
    isNew: ending?.day === day && ending.isOver,
  };
}
