import { type Axis, yarnOn } from "@foyer/shared";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import {
  type AccessibilityActionEvent,
  type HostInstance,
  View,
  type ViewProps,
} from "react-native";
import { stylesFrom } from "../../design/design";
import { squareCorner } from "../../design/drawn-square";
import { focusOn } from "../../design/focus";
import { elementOf } from "../../design/moved-view";
import { leavesMoves, saidAsPicture } from "../../design/views";
import type { Key } from "../../frame/key";
import { useStore } from "../../frame/store";
import { useBoardKeys } from "../board-keys";
import type { BoardProps } from "../game";
import { followBoardFingers } from "./board-fingers";
import { type BoardLayout, layBoard } from "./board-layout";
import { squareWords } from "./board-words";
import type { PuzzleGame } from "./puzzle-game";
import { SlidingBoard } from "./sliding-board";
import { YarnBoard } from "./yarn-board";

/** The board on Yarn's page, which someone plays, or only looks at. One that was solved on another
 *  device looks as it did there. */
export function PlayedBoard({
  name,
  play: game,
  isPlayed,
  solved,
  room,
  takesFocus,
}: BoardProps<PuzzleGame>) {
  const around = useRef<HostInstance>(null);
  const isSolved = !isPlayed;
  const layout = layBoard(game.board.puzzle, room);
  const board = useMemo(() => {
    const { squares, slides = 0 } = solved ?? {};
    const isSame = !squares || game.board.shown.get().squares === squares;
    return isSame ? game.board : SlidingBoard.solved(game.board.puzzle, { squares, slides });
  }, [game, solved]);
  const size = { width: layout.width, height: layout.width };
  return (
    <View
      ref={around}
      {...(isSolved ? saidAsPicture("The puzzle, untangled") : {})}
      style={[size, isPlayed ? leavesMoves : null]}
    >
      <View aria-hidden style={size}>
        <YarnBoard board={board} layout={layout} isSolved={isSolved} />
      </View>
      {isPlayed ? (
        <SquaresToSlide
          name={name}
          game={game}
          layout={layout}
          around={around}
          takesFocus={takesFocus}
        />
      ) : null}
    </View>
  );
}

const arrows: Record<string, readonly [axis: Axis, by: 1 | -1]> = {
  ArrowUp: ["column", -1],
  ArrowDown: ["column", 1],
  ArrowLeft: ["row", -1],
  ArrowRight: ["row", 1],
};

const slides = [
  { name: "left", label: "Slide the row left", key: "ArrowLeft" },
  { name: "right", label: "Slide the row right", key: "ArrowRight" },
  { name: "up", label: "Slide the column up", key: "ArrowUp" },
  { name: "down", label: "Slide the column down", key: "ArrowDown" },
];

function SquaresToSlide({
  name,
  game,
  layout,
  around,
  takesFocus,
}: {
  name: string;
  game: PuzzleGame;
  layout: BoardLayout;
  around: RefObject<HostInstance | null>;
  takesFocus: boolean;
}) {
  const { board } = game;
  const { puzzle } = board;
  const { size, side } = layout;
  const styles = useStyles();
  const { squares, count } = useStore(board.shown);
  const yarn = useMemo(() => yarnOn(puzzle, squares), [puzzle, squares]);
  const [at, setAt] = useState(0);
  const cells = useRef(new Map<number, HostInstance>());
  const laid = useRef(layout);
  laid.current = layout;
  useEffect(() => {
    if (!around.current) return;
    return followBoardFingers(elementOf(around.current), {
      board,
      layout: () => laid.current,
      isFree: () => !game.isOver,
      touched: setAt,
      slid: () => game.slid(),
    });
  }, [around, board, game]);
  const starts = useRef(takesFocus);
  useEffect(() => {
    const first = cells.current.get(0);
    if (starts.current && first) focusOn(elementOf(first));
  }, []);
  const slideFrom = (square: number, key: string) => {
    const [axis, by] = arrows[key] ?? [];
    if (axis && by)
      game.slide(axis, axis === "row" ? Math.floor(square / size) : square % size, by);
  };
  const press = ({ key, altKey, ctrlKey, metaKey, shiftKey }: Key): number | null => {
    const [axis, by] = arrows[key] ?? [];
    if (!axis || !by || altKey || ctrlKey || metaKey || game.isOver) return null;
    if (shiftKey) {
      slideFrom(at, key);
      return at;
    }
    const along = axis === "row" ? at % size : Math.floor(at / size);
    const isOver = along + by < 0 || along + by >= size;
    const next = isOver ? at : at + by * (axis === "row" ? 1 : size);
    setAt(next);
    return next;
  };
  const ringed = useBoardKeys(cells, around, press);
  const each = Array.from({ length: size }, (_, index) => index);
  const place = { left: layout.around, top: layout.around };
  return (
    <View
      role={"grid" as ViewProps["role"]}
      aria-label={`${name}. Arrow keys move between squares, and Shift with an arrow slides`}
      style={[styles.grid, place]}
    >
      {each.map((row) => (
        <View key={row} role={"row" as ViewProps["role"]} style={styles.row}>
          {each.map((column) => {
            const square = row * size + column;
            return (
              <View
                key={column}
                ref={(view) => {
                  if (view) cells.current.set(square, view);
                  return () => void cells.current.delete(square);
                }}
                accessible
                role={"gridcell" as ViewProps["role"]}
                aria-label={squareWords(puzzle, { squares, count }, yarn, square)}
                tabIndex={square === at ? 0 : -1}
                onFocus={() => setAt(square)}
                accessibilityActions={slides}
                onAccessibilityAction={({ nativeEvent }: AccessibilityActionEvent) => {
                  const slide = slides.find(({ name }) => name === nativeEvent.actionName);
                  if (slide) slideFrom(square, slide.key);
                }}
                style={[
                  { width: side, height: side, borderRadius: side * squareCorner },
                  ringed === square && styles.ringed,
                ]}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, lines }) => ({
  grid: { position: "absolute" },
  row: { flexDirection: "row" },
  ringed: { borderWidth: lines.focus, borderColor: colours.focus },
}));
