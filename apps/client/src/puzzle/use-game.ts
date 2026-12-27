import { fewestSlides, type Puzzle, type SolvedPuzzle, solvePuzzle } from "@foyer/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { movesAreInstant } from "../design/reduced-motion";
import { paces, puzzleWaits } from "../design/tokens";
import { messages } from "../frame/messages";
import { useStore } from "../frame/store";
import { showQuiltDay } from "../habits/quilt-at";
import { clock } from "../household/clock";
import { useHousehold, useView } from "../household/household-context";
import { solvedWords } from "./board-words";
import { halfway, madePuzzles } from "./on-this-device";
import { PuzzleGame } from "./puzzle-game";
import { SlidingBoard } from "./sliding-board";

/** The puzzle of a day, or null until this device has made it. */
export function usePuzzleOf(day: string): Puzzle | null {
  const made = useStore(madePuzzles.byDay).get(day);
  const last = useRef<{ day: string; puzzle: Puzzle } | null>(null);
  if (made) last.current = { day, puzzle: made };
  const puzzle = last.current?.day === day ? last.current.puzzle : null;
  const isMissing = puzzle === null;
  useEffect(() => (isMissing ? madePuzzles.want(day) : undefined), [day, isMissing]);
  return puzzle;
}

/** The puzzle of a day as its page shows it. */
export type GameOfDay = {
  /** What someone slides, or null once the page shows it solved, or until it's made. */
  game: PuzzleGame | null;
  board: SlidingBoard | null;
  /** How it was solved, once its last slide has settled. */
  solved: SolvedPuzzle | null;
  /** Whether it was solved here, while the page was open. */
  isNew: boolean;
};

/** The game of a member's puzzle of a day, which goes on from what this device kept of it. The slide
 *  that solves it ticks the day once it has settled, also when they leave the page meanwhile.
 *  `beforeEnd` is called right before the page shows it solved. */
export function useGameOf(
  id: string,
  day: string,
  {
    puzzle,
    isPlayed,
    beforeEnd,
  }: {
    puzzle: Puzzle | null;
    isPlayed: boolean;
    beforeEnd: () => void;
  },
): GameOfDay {
  const household = useHousehold();
  const [ending, setEnding] = useState<{ day: string; isOver: boolean } | null>(null);
  const ticked = useView((view): SolvedPuzzle | null => {
    const tick = view.ticksOf(id).find(({ occurrence }) => occurrence === day);
    if (!tick) return null;
    return { squares: tick.solved?.squares ?? "", slides: tick.solved?.slides ?? 0 };
  });
  const latest = useRef(beforeEnd);
  latest.current = beforeEnd;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const game = useMemo(() => {
    if (!puzzle) return null;
    const { memberId } = household;
    return new PuzzleGame(puzzle, halfway.slidesOf(puzzle, day, memberId), {
      slid: (slides) => halfway.keep(day, memberId, slides),
      solved: (answer) => {
        setEnding({ day, isOver: false });
        messages.speak(solvedWords(answer.slides, fewestSlides));
        const { duration } = puzzle.twist?.is === "cat" ? paces.catWalk : paces.slide;
        const settled = movesAreInstant() ? 0 : duration;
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
  }, [puzzle, day, household, id]);
  const isEnding = ending?.day === day && !ending.isOver;
  const goesOn = ticked === null && isPlayed;
  useEffect(() => {
    if (goesOn) game?.look();
  }, [game, goesOn]);
  const board = useMemo(() => {
    if (!game || !ticked?.squares) return game?.board ?? null;
    const isSame = game.board.shown.get().squares === ticked.squares;
    return isSame ? game.board : SlidingBoard.solved(game.board.puzzle, ticked);
  }, [game, ticked]);
  return {
    game: ticked === null || isEnding ? game : null,
    board,
    solved: isEnding ? null : ticked,
    isNew: ending?.day === day && ending.isOver,
  };
}
