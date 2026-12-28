import { useDesign } from "./design";
import { Rect } from "./drawing";
import { type Drawn, drawnSquare, squareCorner } from "./drawn-square";

/** What a square of a puzzle lies on: a plain one, one that's held still, or one that moves with those
 *  beside it. */
export type SquareKind = "square" | "heldSquare" | "tiedSquare";

const between = 5;

/** What a square of a puzzle lies on, with its top left corner `at`. */
export function PuzzleSquare({ at, kind }: { at: Drawn; kind: SquareKind }) {
  const { colours } = useDesign();
  const side = drawnSquare - between;
  return (
    <Rect
      x={at.x + between / 2}
      y={at.y + between / 2}
      width={side}
      height={side}
      rx={squareCorner * drawnSquare}
      fill={colours[kind]}
    />
  );
}
