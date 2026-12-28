import { type Blanket, clothsOf, type LaidCloths, placeOnBoard, squaresUnder } from "@foyer/shared";
import { type Dye, Fringe, fringe, Seam } from "../../design/cloth";
import { pastBlanket, seamAround } from "../../design/cloth-shape";
import { useDesign } from "../../design/design";
import { Rect } from "../../design/drawing";
import { drawnSquare } from "../../design/drawn-square";
import type { Motion } from "../../design/motion";
import type { MovedLook } from "../../design/moved-look";
import { blanketEnds } from "../../design/tokens";
import { fromCorner } from "../../design/views";
import { MovedPart } from "./drawn-part";
import { dyeOf } from "./dye-of";
import { partOfEnd, trackOfEnd } from "./part-of-end";

type Finished = { blanket: Blanket; laid: LaidCloths; scale: number; ends: Motion };

const seamParts = 12;

/** The seam that runs round a finished blanket, and its fringe, as it `ends`. */
export function SeamAndFringe({ blanket, laid, scale, ends }: Finished) {
  const squares = squaresOf(blanket);
  const isThere = (x: number, y: number) => squares.some((each) => each.x === x && each.y === y);
  const { sides } = pastBlanket;
  const whole = blanket.size * drawnSquare;
  const each = blanketEnds.seam.lasts / seamParts;
  return (
    <>
      {squares
        .filter(({ x, y }) => !isThere(x, y + 1))
        .map(({ x, y }) => {
          const after = blanketEnds.fringe.after + x * fringe.threads * blanketEnds.fringe.each;
          const drops: MovedLook = {
            heighten: trackOfEnd({ after, lasts: blanketEnds.fringe.lasts }),
          };
          const at = { x: x * drawnSquare, y: (y + 1) * drawnSquare - 7 };
          return (
            <MovedPart
              key={`${x},${y}`}
              at={{ ...at, width: drawnSquare, height: fringe.tall }}
              scale={scale}
              motion={ends}
              look={drops}
              style={fromCorner}
            >
              <Fringe dye={dyeOnTop(blanket, laid, y * blanket.size + x)} />
            </MovedPart>
          );
        })}
      {seamAround(squares, seamParts).map((line, part) => {
        const after = blanketEnds.seam.after + part * each;
        return (
          <MovedPart
            // biome-ignore lint/suspicious/noArrayIndexKey: a part of the seam is its place.
            key={part}
            at={{ x: 0, y: 0, width: whole + sides, height: whole + sides }}
            scale={scale}
            motion={ends}
            look={{ opacity: trackOfEnd({ after, lasts: each }) }}
          >
            <Seam line={line} />
          </MovedPart>
        );
      })}
    </>
  );
}

const brightest = 0.53;

/** The light that passes over a finished blanket from one corner to the other as it `ends`. */
export function PassingLight({ blanket, scale, ends }: Omit<Finished, "laid">) {
  const { colours } = useDesign();
  const whole = blanket.size * drawnSquare;
  const { after, each, lasts } = blanketEnds.light;
  const squares = squaresOf(blanket);
  return Array.from({ length: 2 * blanket.size - 1 }, (_, far) => {
    const start = after + far * each;
    const passes: MovedLook = {
      opacity: {
        at: [partOfEnd(start), partOfEnd(start + lasts / 2), partOfEnd(start + lasts)],
        is: [0, brightest, 0],
      },
    };
    return (
      <MovedPart
        // biome-ignore lint/suspicious/noArrayIndexKey: how far across it is says which part it is.
        key={far}
        at={{ x: 0, y: 0, width: whole, height: whole }}
        scale={scale}
        motion={ends}
        look={passes}
      >
        {squares
          .filter(({ x, y }) => x + y === far)
          .map(({ x, y }) => (
            <Rect
              key={x}
              x={x * drawnSquare}
              y={y * drawnSquare}
              width={drawnSquare}
              height={drawnSquare}
              fill={colours.shine}
            />
          ))}
      </MovedPart>
    );
  });
}

function squaresOf(blanket: Blanket) {
  return [...blanket.numbers].flatMap((number, square) =>
    number === "0" ? [] : [placeOnBoard(blanket, square)],
  );
}

function dyeOnTop(blanket: Blanket, laid: LaidCloths, square: number): Dye {
  const top = clothsOf(blanket, laid.cut).findLastIndex((cloth, index) => {
    const corner = laid.corners[index] ?? null;
    if (corner === null) return false;
    return squaresUnder(blanket, cloth, placeOnBoard(blanket, corner))?.includes(square);
  });
  return dyeOf(blanket, Math.max(0, top));
}
