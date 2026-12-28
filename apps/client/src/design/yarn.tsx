import type { Yarn } from "@foyer/shared";
import type { Colours, Hue } from "./colours";
import { useDesign } from "./design";
import { Circle, Group, Path, Rect } from "./drawing";

/** How wide a square of the puzzle is in its drawings, which are drawn at any size. */
export const drawnSquare = 100;

/** How round the corners of a square are, for its width. */
export const squareCorner = 0.21;

/** Where something is in a drawing. */
export type Drawn = { x: number; y: number };

/** What a square of the puzzle lies on: one that slides, one that's held still, or one that slides
 *  with those beside it. */
export type SquareKind = "square" | "heldSquare" | "tiedSquare";

const hues: Record<Yarn, Hue> = { 0: "berry", 1: "ochre", 2: "teal" };
const holes: Record<Yarn, readonly (readonly [x: number, y: number])[]> = {
  0: [
    [-7, 0],
    [7, 0],
  ],
  1: [
    [0, -8],
    [-7, 5],
    [7, 5],
  ],
  2: [
    [-6, -6],
    [6, -6],
    [-6, 6],
    [6, 6],
  ],
};

const pieces = [
  ["M50 0V100", "M0 50H100"],
  ["M50 0A50 50 0 0 1 0 50", "M100 50A50 50 0 0 0 50 100"],
  ["M50 0A50 50 0 0 0 100 50", "M0 50A50 50 0 0 1 50 100"],
] as const;

const pastTheEdges = [
  ["M50 -.6V100.6", "M-.6 50H100.6"],
  ["M50 -.6V0A50 50 0 0 1 0 50H-.6", "M100.6 50H100A50 50 0 0 0 50 100V100.6"],
  ["M50 -.6V0A50 50 0 0 0 100 50H100.6", "M-.6 50H0A50 50 0 0 1 50 100V100.6"],
] as const;

const besideTopPiece = "M50 2.5V97.5";

/** What a square has on it: how its two pieces of yarn lie, as `Puzzle.squares` says, and which piece
 *  is the first, which passes over the other. */
export type PieceOfYarn = { kind: 0 | 1 | 2; piece: 0 | 1; yarn: Yarn | null };

/** A piece of yarn on a square. Where it passes over another, what the square lies `on` shows beside
 *  it. */
export function YarnPiece({ kind, piece, yarn, on }: PieceOfYarn & { on?: SquareKind | null }) {
  return (
    <Strand
      outline={pieces[kind][piece]}
      reaching={pastTheEdges[kind][piece]}
      yarn={yarn}
      on={kind === 0 && piece === 0 ? (on ?? null) : null}
    />
  );
}

/** The loop outside the board that joins the yarn at two places, round a corner or beside it. */
export function YarnLoop({
  from,
  to,
  isRoundCorner,
  yarn,
}: {
  from: Drawn;
  to: Drawn;
  isRoundCorner: boolean;
  yarn: Yarn | null;
}) {
  const bow = `A50 50 0 ${isRoundCorner ? 1 : 0} 1`;
  return <Strand outline={`M${from.x} ${from.y}${bow} ${to.x} ${to.y}`} yarn={yarn} on={null} />;
}

function Strand({
  outline,
  reaching: whole = outline,
  yarn,
  on,
}: {
  outline: string;
  reaching?: string;
  yarn: Yarn | null;
  on: SquareKind | null;
}) {
  const { colours } = useDesign();
  const colour = colourOf(colours, yarn);
  return (
    <>
      {on ? (
        <Path d={besideTopPiece} stroke={colours[on]} strokeWidth={27} strokeLinecap="butt" />
      ) : null}
      <Path d={whole} stroke={colour} strokeWidth={19} strokeLinecap="butt" />
      <Path
        d={outline}
        stroke={colours.yarnShade}
        strokeWidth={19}
        strokeLinecap="butt"
        strokeDasharray="1.8 6.2"
      />
      <Path d={outline} stroke={colours.yarnLight} strokeWidth={8} strokeLinecap="butt" />
    </>
  );
}

/** The button a yarn is tied to, outside the board, whose holes tell the yarns apart without their
 *  colours. The yarn meets the board at `edge`. */
export function YarnButton({ at, edge, yarn }: { at: Drawn; edge: Drawn; yarn: Yarn }) {
  const { colours } = useDesign();
  const colour = colourOf(colours, yarn);
  return (
    <>
      <Path
        d={`M${at.x} ${at.y}L${edge.x} ${edge.y}`}
        stroke={colour}
        strokeWidth={19}
        strokeLinecap="butt"
      />
      <Circle cx={at.x} cy={at.y} r={25} fill={colour} />
      <Circle cx={at.x} cy={at.y} r={24} stroke={colours.yarnShade} strokeWidth={2} />
      <Circle cx={at.x} cy={at.y} r={17} stroke={colours.buttonGroove} strokeWidth={2} />
      {holes[yarn].map(([x, y]) => (
        <Circle key={`${x},${y}`} cx={at.x + x} cy={at.y + y} r={3.6} fill={colours.paper} />
      ))}
    </>
  );
}

/** What a square of the puzzle lies on, with its top left corner `at`. */
export function PuzzleSquare({ at, kind }: { at: Drawn; kind: SquareKind }) {
  const { colours } = useDesign();
  return <Rect x={at.x + 2.5} y={at.y + 2.5} width={95} height={95} rx={21} fill={colours[kind]} />;
}

/** The circle a pen draws where two colours cross. */
export function CrossingMark() {
  const { colours } = useDesign();
  return (
    <Path
      d="M56 21C72 22 80 36 79 51C78 68 65 80 48 79C31 78 20 65 21 48C22 32 34 20 52 20C58 20 63 22 67 25"
      stroke={colours.ink}
      strokeWidth={3.2}
    />
  );
}

/** A bead on the square at `at`, which waits, hollow, for yarn of its own colour, and is threaded on
 *  the piece that has it. */
export function Bead({ at, yarn, on }: { at: Drawn; yarn: Yarn; on: PieceOfYarn | null }) {
  const { colours } = useDesign();
  const colour = colourOf(colours, yarn);
  const { x, y } = middleOf(at, on);
  return (
    <>
      <Rect
        x={at.x + 4.5}
        y={at.y + 4.5}
        width={91}
        height={91}
        rx={19}
        stroke={colour}
        strokeWidth={4}
        {...(on ? {} : { strokeDasharray: "9 8" })}
      />
      <Circle
        cx={x}
        cy={y}
        r={17}
        fill={on ? colour : colours.paper}
        stroke={on ? colours.ink : colour}
        strokeWidth={on ? 3 : 5}
      />
      {on ? <Circle cx={x - 5} cy={y - 6} r={4} fill={colours.shine} /> : null}
    </>
  );
}

function middleOf(at: Drawn, on: PieceOfYarn | null): Drawn {
  const [near, far] = [35.4, 64.6];
  if (!on || on.kind === 0) return { x: at.x + 50, y: at.y + 50 };
  const isLeft = on.kind === 1 ? on.piece === 0 : on.piece === 1;
  return { x: at.x + (isLeft ? near : far), y: at.y + (on.piece === 0 ? near : far) };
}

/** The pin in the square at `at`, which holds it. */
export function Pin({ at }: { at: Drawn }) {
  const { colours } = useDesign();
  return (
    <Group transform={`translate(${at.x} ${at.y})`}>
      <Path d="M18 22L30 34" stroke={colours.label} strokeWidth={3} />
      <Circle cx={17} cy={19} r={10} fill={colours.ink} />
      <Circle cx={14} cy={15.5} r={2.8} fill={colours.onInk} />
    </Group>
  );
}

/** A bow that ties two rows or columns together, at one end of the line between them. */
export function Bow({ at, isTurned }: { at: Drawn; isTurned: boolean }) {
  const { colours } = useDesign();
  const drawn = { fill: colours.hues.plum.own, stroke: colours.paper, strokeWidth: 2.5 };
  return (
    <Group transform={`translate(${at.x} ${at.y}) rotate(${isTurned ? 90 : 0})`}>
      <Path d="M-4 2L-12 23L-3 19L0 4L3 19L12 23L4 2Z" {...drawn} />
      <Path d="M0 0C-9-18-29-16-27 0S-9 14 0 0C9-18 29-16 27 0S9 14 0 0Z" {...drawn} />
      <Circle cx={0} cy={0} r={6.5} {...drawn} />
    </Group>
  );
}

const paw = [
  "M-6 3a6 5 0 1 0 12 0a6 5 0 1 0-12 0",
  "M-9.7-4a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0",
  "M-5.1-7a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0",
  "M.1-7a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0",
  "M4.7-4a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0",
].join("");

/** The paw prints in the square at `at`, where the cat goes next. */
export function PawPrints({ at }: { at: Drawn }) {
  const { colours } = useDesign();
  return [
    { x: at.x + 18, y: at.y + 31 },
    { x: at.x + 36, y: at.y + 18 },
  ].map(({ x, y }) => (
    <Group key={x} transform={`translate(${x} ${y})`}>
      <Path d={paw} stroke={colours.square} strokeWidth={4} />
      <Path d={paw} fill={colours.ink} />
    </Group>
  ));
}

/** Where the cat is drawn from the top left corner of its square, and how large its drawing is. */
export const catInSquare = { left: -4, top: -14, width: 76, height: 66 } as const;

const catBody = "M8 58C6 40 12 33 13 26L10 5L21 13Q28 10 35 13L46 5L43 26C44 33 52 40 48 58Z";
const catTail = "M47 50C66 52 68 34 58 30";

/** The cat, sitting. */
export function Cat() {
  const { colours } = useDesign();
  const { ink, paper } = colours;
  return (
    <>
      <Path d={catTail} stroke={paper} strokeWidth={13} />
      <Path d={catTail} stroke={ink} strokeWidth={8} />
      <Path d={catBody} stroke={paper} strokeWidth={3} />
      <Path d={catBody} fill={ink} />
      <Circle cx={21.5} cy={23} r={2.7} fill={paper} />
      <Circle cx={34.5} cy={23} r={2.7} fill={paper} />
      <Path d="M26 28h4l-2 2.5z" fill={colours.hues.berry.own} />
      <Path
        d="M14 28L5 26M14 31L5 32M42 28L51 26M42 31L51 32"
        stroke={paper}
        strokeOpacity={0.55}
        strokeWidth={1.3}
      />
      <Path d="M22 57v-9M34 57v-9" stroke={paper} strokeOpacity={0.4} strokeWidth={2} />
    </>
  );
}

/** A ball of the three yarns, with its end hanging loose, in a drawing of 24 by 24. */
export function BallOfYarn() {
  const { colours } = useDesign();
  const { berry, ochre, teal } = colours.hues;
  const { ink } = colours;
  return (
    <>
      <Circle cx={10.5} cy={10.5} r={8} fill={berry.own} />
      <Path d="M9.300 2.700c4 1.500 7.700 5.300 9.100 9A8 8 0 0 0 9.300 2.700z" fill={ochre.own} />
      <Path
        d="M2.700 12.200c2.600.4 4.800 2.700 5.500 5.900A8 8 0 0 1 2.700 12.200z"
        fill={teal.own}
      />
      <Path
        d="M4.700 5.200c4.300.8 8.700 5.700 8.900 12.700M7 3.300c4.700 1.200 9.200 6 9.700 12.200M3 8c3.800.7 7.300 5 7.700 10.500"
        stroke={colours.card}
        strokeOpacity={0.55}
        strokeWidth={0.9}
      />
      <Path
        d="M15.300 16.900c1.200 2.900 3.200 4.200 6.200 4.100"
        stroke={ink}
        strokeWidth={1.15}
      />
      <Path d="M18.500 10.500a8 8 0 1 1-16 0a8 8 0 1 1 16 0" stroke={ink} strokeWidth={1.15} />
    </>
  );
}

function colourOf(colours: Colours, yarn: Yarn | null): string {
  return yarn === null ? colours.looseYarn : colours.hues[hues[yarn]].own;
}
