import { heldSquare, isHeld, linesWith, type Puzzle, type Yarn, yarnOn } from "@foyer/shared";
import { memo, type ReactNode, useLayoutEffect, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { BlackCat, blackCatInSquare } from "../../design/cats";
import { Drawing, Group } from "../../design/drawing";
import { type Drawn, drawnSquare } from "../../design/drawn-square";
import { Motion, useMotionTo } from "../../design/motion";
import { type MovedLook, track } from "../../design/moved-look";
import { MovedView } from "../../design/moved-view";
import { PuzzleSquare, type SquareKind } from "../../design/puzzle-square";
import { type Pace, paces, puzzleBoard } from "../../design/tokens";
import { clipped } from "../../design/views";
import {
  Bead,
  Bow,
  CrossingMark,
  PawPrints,
  type PieceOfYarn,
  Pin,
  YarnButton,
  YarnLoop,
  YarnPiece,
} from "../../design/yarn";
import { useStore } from "../../frame/store";
import { type BoardLayout, edgeAt, placeOfSquare } from "./board-layout";
import type { Moving, SlidingBoard } from "./sliding-board";

/** A puzzle's board as it's drawn: its squares, which lie still, the yarn that slides over them, and
 *  the buttons and loops around it. Once it's `solved`, the yarn left loose goes pale, and what the
 *  twist put on it fades. The cat walks at `walks`. */
export function YarnBoard({
  board,
  layout,
  isSolved = false,
  walks = paces.catWalk,
}: {
  board: SlidingBoard;
  layout: BoardLayout;
  isSolved?: boolean;
  walks?: Pace;
}) {
  const { puzzle } = board;
  const { squares, count, moving } = useStore(board.shown);
  const yarn = useMemo(() => yarnOn(puzzle, squares), [puzzle, squares]);
  const solved = useMotionTo(isSolved ? 1 : 0, paces.pale);
  const kinds = useMemo(
    () => squaresOf(puzzle).map((square) => (isSolved ? "square" : kindOf(puzzle, count, square))),
    [puzzle, count, isSolved],
  );
  const pieces = squaresOf(puzzle).map((square): readonly [PieceOfYarn, PieceOfYarn] =>
    piecesOf(squares[square], yarn.pieces[square]),
  );
  const { twist } = puzzle;
  return (
    <>
      <OverBoard layout={layout}>
        <Squares puzzle={puzzle} layout={layout} kindsByComma={kinds.join()} />
      </OverBoard>
      {isSolved ? (
        <>
          <MovedView motion={solved} look={pales} style={styles.over}>
            <OverBoard layout={layout}>
              <Yarns puzzle={puzzle} layout={layout} pieces={pieces} loops={yarn.loops} isLoose />
            </OverBoard>
          </MovedView>
          <OverBoard layout={layout}>
            <Yarns puzzle={puzzle} layout={layout} pieces={pieces} loops={yarn.loops} />
          </OverBoard>
        </>
      ) : (
        <>
          <OverBoard layout={layout}>
            <Loops puzzle={puzzle} layout={layout} loops={yarn.loops} />
          </OverBoard>
          {pieces.map((both, square) =>
            isMoving(puzzle, moving, square) ? null : (
              <OneSquare
                // biome-ignore lint/suspicious/noArrayIndexKey: a square is its place.
                key={square}
                {...placeOfSquare(layout, square)}
                side={layout.side}
                kind={both[0].kind}
                first={both[0].yarn}
                second={both[1].yarn}
                on={kinds[square] ?? "square"}
                isCrossed={yarn.crossed.has(square)}
              />
            ),
          )}
          {moving ? (
            <MovingLines
              board={board}
              layout={layout}
              moving={moving}
              pieces={pieces}
              kinds={kinds}
              crossed={yarn.crossed}
            />
          ) : null}
        </>
      )}
      <OverBoard layout={layout}>
        <Buttons puzzle={puzzle} layout={layout} />
        {twist?.is === "beads"
          ? twist.beads.map(({ square, yarn: wanted }) => (
              <Bead
                key={square}
                at={drawnAt(layout, square)}
                yarn={wanted}
                on={pieces[square]?.find((piece) => piece.yarn === wanted) ?? null}
              />
            ))
          : null}
      </OverBoard>
      {twist && twist.is !== "beads" && twist.is !== "loose" ? (
        <MovedView motion={solved} look={fades} style={styles.over}>
          <OverBoard layout={layout}>
            <OfTwist puzzle={puzzle} layout={layout} count={count} />
          </OverBoard>
        </MovedView>
      ) : null}
      {twist?.is === "cat" ? (
        <WalkingCat layout={layout} walk={twist.walk} count={count} pace={walks} />
      ) : null}
    </>
  );
}

/** A board of `size` rows and columns with nothing on it yet. */
export function EmptyBoard({ layout }: { layout: BoardLayout }) {
  const puzzle = { size: layout.size };
  const kinds = squaresOf(puzzle)
    .map(() => "square")
    .join();
  return (
    <View style={{ width: layout.width, height: layout.width }}>
      <OverBoard layout={layout}>
        <Squares puzzle={puzzle} layout={layout} kindsByComma={kinds} />
      </OverBoard>
    </View>
  );
}

const pales: MovedLook = { opacity: track(1, puzzleBoard.looseYarn) };
const fades: MovedLook = { opacity: track(1, 0) };

function OverBoard({ layout, children }: { layout: BoardLayout; children: ReactNode }) {
  const box = (layout.width / layout.side) * drawnSquare;
  return (
    <View style={styles.over}>
      <Drawing width={layout.width} height={layout.width} box={[box, box]}>
        {children}
      </Drawing>
    </View>
  );
}

const Squares = memo(function Squares({
  puzzle,
  layout,
  kindsByComma,
}: {
  puzzle: Pick<Puzzle, "size">;
  layout: BoardLayout;
  kindsByComma: string;
}) {
  const each = kindsByComma.split(",") as SquareKind[];
  return squaresOf(puzzle).map((square) => (
    <PuzzleSquare key={square} at={drawnAt(layout, square)} kind={each[square] ?? "square"} />
  ));
});

type OnBoard = {
  puzzle: Puzzle;
  layout: BoardLayout;
  pieces: readonly (readonly [PieceOfYarn, PieceOfYarn])[];
  loops: ReadonlyMap<number, Yarn | null>;
};

function Yarns({
  puzzle,
  layout,
  pieces,
  loops,
  isLoose = false,
}: OnBoard & { isLoose?: boolean }) {
  const isShown = (yarn: Yarn | null) => (yarn === null) === isLoose;
  return (
    <>
      <Loops puzzle={puzzle} layout={layout} loops={loops} isShown={isShown} />
      {pieces.map(([first, second], square) => {
        const { x, y } = drawnAt(layout, square);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a square is its place.
          <Group key={square} transform={`translate(${x} ${y})`}>
            {isShown(second.yarn) ? <YarnPiece {...second} /> : null}
            {isShown(first.yarn) ? <YarnPiece {...first} on="square" /> : null}
          </Group>
        );
      })}
    </>
  );
}

function Loops({
  puzzle: { size },
  layout,
  loops,
  isShown = () => true,
}: Omit<OnBoard, "pieces"> & { isShown?: (yarn: Yarn | null) => boolean }) {
  return [...loops]
    .filter(([, yarn]) => isShown(yarn))
    .map(([place, yarn]) => (
      <YarnLoop
        key={place}
        from={drawnEdge(layout, place)}
        to={drawnEdge(layout, (place + 1) % (size * 4))}
        isRoundCorner={place % size === size - 1}
        yarn={yarn}
      />
    ));
}

type ShownSquare = {
  kind: PieceOfYarn["kind"];
  first: Yarn | null;
  second: Yarn | null;
  on: SquareKind;
  isCrossed: boolean;
};

function OnSquare({ kind, first, second, on, isCrossed }: ShownSquare) {
  return (
    <>
      <YarnPiece kind={kind} piece={1} yarn={second} />
      <YarnPiece kind={kind} piece={0} yarn={first} on={on} />
      {isCrossed ? <CrossingMark /> : null}
    </>
  );
}

const OneSquare = memo(function OneSquare({
  x,
  y,
  side,
  ...shown
}: ShownSquare & { x: number; y: number; side: number }) {
  return (
    <View style={[styles.square, { left: x, top: y }]}>
      <Drawing width={side} height={side} box={[drawnSquare, drawnSquare]}>
        <OnSquare {...shown} />
      </Drawing>
    </View>
  );
});

const clipsBeyond = 0.03;

function MovingLines({
  board,
  layout,
  moving,
  pieces,
  kinds,
  crossed,
}: {
  board: SlidingBoard;
  layout: BoardLayout;
  moving: Moving;
  pieces: OnBoard["pieces"];
  kinds: readonly SquareKind[];
  crossed: ReadonlySet<number>;
}) {
  const { size, side, around } = layout;
  const isRow = moving.axis === "row";
  const beyond = Math.round(side * clipsBeyond);
  const long = size * side;
  const moved = { at: [-size, size], is: [-long, long] };
  const squareAt = (line: number, along: number) => {
    const on = ((along % size) + size) % size;
    return isRow ? line * size + on : on * size + line;
  };
  const wide = 3 * size * drawnSquare;
  const box: [number, number] = isRow ? [wide, drawnSquare] : [drawnSquare, wide];
  return (
    <View
      style={[
        styles.square,
        clipped,
        {
          left: around - beyond,
          top: around - beyond,
          width: long + 2 * beyond,
          height: long + 2 * beyond,
        },
      ]}
    >
      {moving.lines.map((line) => {
        const [across, before] = [beyond + line * side, beyond - long];
        return (
          <MovedView
            key={line}
            motion={board.offset}
            look={isRow ? { translateX: moved } : { translateY: moved }}
            style={[styles.square, { left: isRow ? before : across, top: isRow ? across : before }]}
          >
            <Drawing width={isRow ? 3 * long : side} height={isRow ? side : 3 * long} box={box}>
              {Array.from({ length: 3 * size }, (_, along) => {
                const place = squareAt(line, along + moving.by);
                const [first, second] = pieces[place] ?? [];
                const at = along * drawnSquare;
                return (
                  <Group
                    // biome-ignore lint/suspicious/noArrayIndexKey: a square is its place.
                    key={along}
                    transform={isRow ? `translate(${at} 0)` : `translate(0 ${at})`}
                  >
                    <OnSquare
                      kind={first?.kind ?? 0}
                      first={first?.yarn ?? null}
                      second={second?.yarn ?? null}
                      on={kinds[place] ?? "square"}
                      isCrossed={crossed.has(place)}
                    />
                  </Group>
                );
              })}
            </Drawing>
          </MovedView>
        );
      })}
    </View>
  );
}

const fromEdge = 28;

const Buttons = memo(function Buttons({ puzzle, layout }: { puzzle: Puzzle; layout: BoardLayout }) {
  return [...puzzle.edge].map((what, place) => {
    const yarn = "ABC".indexOf(what);
    if (yarn < 0) return null;
    const { side } = edgeAt(puzzle.size, place);
    const edge = drawnEdge(layout, place);
    const [outX = 0, outY = 0] = [
      [0, -fromEdge],
      [fromEdge, 0],
      [0, fromEdge],
      [-fromEdge, 0],
    ][side] as [number, number];
    const at = { x: edge.x + outX, y: edge.y + outY };
    // biome-ignore lint/suspicious/noArrayIndexKey: a button is its place.
    return <YarnButton key={place} at={at} edge={edge} yarn={yarn as Yarn} />;
  });
});

const bowBeyond = 3;

function OfTwist({
  puzzle,
  layout,
  count,
}: {
  puzzle: Puzzle;
  layout: BoardLayout;
  count: number;
}) {
  const { size, twist } = puzzle;
  if (twist?.is === "pin") return <Pin at={drawnAt(layout, twist.square)} />;
  if (twist?.is === "cat") {
    return <PawPrints at={drawnAt(layout, heldSquare(puzzle, count + 1) ?? 0)} />;
  }
  if (twist?.is !== "tied") return null;
  const start = drawnAt(layout, 0);
  const between = (twist.first + 1) * drawnSquare;
  return [-bowBeyond, size * drawnSquare + bowBeyond].map((end) => (
    <Bow
      key={end}
      at={
        twist.axis === "column"
          ? { x: start.x + between, y: start.y + end }
          : { x: start.x + end, y: start.y + between }
      }
      isTurned={twist.axis === "row"}
    />
  ));
}

const [stepsOfHop, hopHeight] = [8, 0.14];

function WalkingCat({
  layout,
  walk,
  count,
  pace,
}: {
  layout: BoardLayout;
  walk: readonly number[];
  count: number;
  pace: Pace;
}) {
  const walked = useRef<Motion>(null);
  walked.current ??= new Motion(count);
  const before = useRef(count);
  const look = useMemo(() => walkOf(layout, walk, count), [layout, walk, count]);
  const scale = layout.side / drawnSquare;
  useLayoutEffect(() => {
    const from = before.current;
    before.current = count;
    if (from === count) return;
    const isStep = Math.abs(count - from) === 1;
    walked.current?.set(isStep ? from : count);
    if (isStep) walked.current?.to(count, pace);
  }, [count, pace]);
  return (
    <MovedView motion={walked.current} look={look} style={styles.over}>
      <Drawing
        width={blackCatInSquare.width * scale}
        height={blackCatInSquare.height * scale}
        box={[blackCatInSquare.width, blackCatInSquare.height]}
      >
        <BlackCat />
      </Drawing>
    </MovedView>
  );
}

function walkOf(layout: BoardLayout, walk: readonly number[], count: number): MovedLook {
  const scale = layout.side / drawnSquare;
  const squareAfter = (steps: number) =>
    placeOfSquare(layout, walk[((steps % walk.length) + walk.length) % walk.length] ?? 0);
  const at = Array.from({ length: 2 * stepsOfHop + 1 }, (_, step) => count - 1 + step / stepsOfHop);
  const places = at.map((steps) => {
    const share = steps - Math.floor(steps);
    const [from, to] = [squareAfter(Math.floor(steps)), squareAfter(Math.floor(steps) + 1)];
    const hop = Math.sin(Math.PI * share) * hopHeight * layout.side;
    return {
      x: from.x + (to.x - from.x) * share + blackCatInSquare.left * scale,
      y: from.y + (to.y - from.y) * share + blackCatInSquare.top * scale - hop,
    };
  });
  return {
    translateX: { at, is: places.map(({ x }) => x) },
    translateY: { at, is: places.map(({ y }) => y) },
  };
}

function squaresOf({ size }: Pick<Puzzle, "size">): number[] {
  return Array.from({ length: size * size }, (_, square) => square);
}

function drawnAt({ side, around, size }: BoardLayout, square: number): Drawn {
  const start = (around / side) * drawnSquare;
  return {
    x: start + (square % size) * drawnSquare,
    y: start + Math.floor(square / size) * drawnSquare,
  };
}

function drawnEdge(layout: BoardLayout, place: number): Drawn {
  const [start, { x, y }] = [drawnAt(layout, 0), edgeAt(layout.size, place)];
  return { x: start.x + x * drawnSquare, y: start.y + y * drawnSquare };
}

function piecesOf(
  square: string | undefined,
  yarns: readonly [Yarn | null, Yarn | null] | undefined,
): readonly [PieceOfYarn, PieceOfYarn] {
  const kind = Number(square) as PieceOfYarn["kind"];
  const [first = null, second = null] = yarns ?? [];
  return [
    { kind, piece: 0, yarn: first },
    { kind, piece: 1, yarn: second },
  ];
}

function kindOf(puzzle: Puzzle, count: number, square: number): SquareKind {
  const [row, column] = [Math.floor(square / puzzle.size), square % puzzle.size];
  if (isHeld(puzzle, count, "row", row) || isHeld(puzzle, count, "column", column)) {
    return "heldSquare";
  }
  const { twist } = puzzle;
  if (twist?.is !== "tied") return "square";
  const line = twist.axis === "row" ? row : column;
  return linesWith(puzzle, twist.axis, line).length > 1 ? "tiedSquare" : "square";
}

function isMoving({ size }: Puzzle, moving: Moving | null, square: number): boolean {
  if (!moving) return false;
  const line = moving.axis === "row" ? Math.floor(square / size) : square % size;
  return moving.lines.includes(line);
}

const styles = StyleSheet.create({
  over: { position: "absolute", left: 0, top: 0, pointerEvents: "none" },
  square: { position: "absolute", pointerEvents: "none" },
});
