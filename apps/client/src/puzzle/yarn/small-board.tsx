import { isHeld } from "@foyer/shared";
import { useEffect, useMemo } from "react";
import { View } from "react-native";
import { movesAreInstant } from "../../design/reduced-motion";
import { paces, puzzleWaits } from "../../design/tokens";
import { layBoard } from "./board-layout";
import type { ShownHow } from "./shown-how";
import { SlidingBoard } from "./sliding-board";
import { YarnBoard } from "./yarn-board";

/** A small board, `width` points wide, that shows how to play by itself, over and over: what slides,
 *  and then the same back. The boards beside it start one after another, by their `index`. With
 *  reduced motion it stands still, as it is at the end. */
export function SmallBoard({
  shows,
  width,
  index,
}: {
  shows: ShownHow;
  width: number;
  index: number;
}) {
  const board = useMemo(() => new SlidingBoard(shows.puzzle), [shows]);
  const layout = useMemo(() => layBoard(shows.puzzle, { width, height: width }), [shows, width]);
  useEffect(() => playByItself(board, shows, index), [board, shows, index]);
  return (
    <View aria-hidden style={{ width, alignItems: "center" }}>
      <View style={{ width: layout.width, height: layout.width }}>
        <YarnBoard board={board} layout={layout} walks={paces.shownSlide} />
      </View>
    </View>
  );
}

function playByItself(board: SlidingBoard, { goes, endsRight }: ShownHow, index: number) {
  const { puzzle, shown } = board;
  board.startOver();
  if (movesAreInstant()) {
    if (endsRight) for (const [axis, line, by] of goes) board.slide(axis, line, by);
    return;
  }
  const isCat = puzzle.twist?.is === "cat";
  const back = goes.toReversed().map(([axis, line, by]) => [axis, line, -by] as const);
  const all = isCat ? goes : [...goes, ...back];
  let next = 0;
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(go, puzzleWaits.between);
  };
  const go = () => {
    const [axis, line, by] = all[next % all.length] ?? ["row", 0, 1];
    if (next % all.length === 0) board.startOver();
    next += 1;
    if (isHeld(puzzle, shown.get().count, axis, line)) return board.nudge(axis, line, wait);
    board.slide(axis, line, by, paces.shownSlide);
    timer = setTimeout(go, paces.shownSlide.duration + puzzleWaits.between);
  };
  timer = setTimeout(go, puzzleWaits.first + index * puzzleWaits.next);
  return () => {
    clearTimeout(timer);
    board.land();
  };
}
