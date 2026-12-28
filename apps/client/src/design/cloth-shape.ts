import type { SquareOfCloth } from "@foyer/shared";
import { type Drawn, drawnSquare } from "./drawn-square";

/** The outlines of a cloth in a drawing: its edge, cut with pinking shears, and the hem inside that,
 *  as a line for each side. */
export type ClothShape = { edge: string; hem: readonly string[] };

const edgeIn = 4;
const hemIn = 13;
const hemCorner = 5;
const tooth = { wide: 11, deep: 4 };

/** The outlines of a cloth of some squares. Those that don't touch are patches of their own. */
export function clothShape(squares: readonly SquareOfCloth[]): ClothShape {
  const loops = loopsAround(squares);
  return {
    edge: loops.map((loop) => pinked(inset(loop, edgeIn))).join(""),
    hem: loops.flatMap((loop) => sidesOf(inset(loop, hemIn), hemCorner)),
  };
}

/** How far the seam around a finished blanket and its fringe reach past its squares. */
export const pastBlanket = { sides: 16, top: 12, bottom: 32 } as const;

const seam = { in: 2, corner: 9 };

/** The seam around a whole blanket in a drawing, in `parts` lines to sew one after another. Each hole
 *  has a seam of its own, sewn meanwhile. */
export function seamAround(squares: readonly SquareOfCloth[], parts: number): string[] {
  const sewn = loopsAround(squares).map((loop) => sidesOf(inset(loop, seam.in), seam.corner));
  return Array.from({ length: parts }, (_, part) =>
    sewn
      .flatMap((sides) =>
        sides.filter((_, side) => Math.floor((side * parts) / sides.length) === part),
      )
      .join(""),
  );
}

type Corner = Drawn & { way: number };

const ways = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
] as const;

function loopsAround(squares: readonly SquareOfCloth[]): Corner[][] {
  const isIn = (x: number, y: number) => squares.some((each) => each.x === x && each.y === y);
  const sides = new Map<string, Corner>();
  const add = (x: number, y: number, way: number) => sides.set(`${x},${y},${way}`, { x, y, way });
  for (const { x, y } of squares) {
    if (!isIn(x, y - 1)) add(x, y, 0);
    if (!isIn(x + 1, y)) add(x + 1, y, 1);
    if (!isIn(x, y + 1)) add(x + 1, y + 1, 2);
    if (!isIn(x - 1, y)) add(x, y + 1, 3);
  }
  const loops: Corner[][] = [];
  for (const first of sides.values()) {
    const loop: Corner[] = [];
    let side: Corner | undefined = first;
    while (side) {
      const { x, y, way }: Corner = side;
      sides.delete(`${x},${y},${way}`);
      if (loop.at(-1)?.way !== way) loop.push(side);
      const { x: right, y: down } = wayOf(way);
      side = [way + 1, way, way + 3]
        .map((next) => sides.get(`${x + right},${y + down},${next % 4}`))
        .find((next) => next !== undefined);
    }
    if (loop.length > 1 && loop[0]?.way === loop.at(-1)?.way) loop.shift();
    loops.push(loop);
  }
  return loops;
}

function wayOf(way: number): Drawn {
  return ways[way % 4] as Drawn;
}

function inset(loop: readonly Corner[], by: number): Drawn[] {
  return loop.map(({ x, y, way }, index) => {
    const from = wayOf(loop.at(index - 1)?.way ?? 0);
    const to = wayOf(way);
    return {
      x: x * drawnSquare - (from.y + to.y) * by,
      y: y * drawnSquare + (from.x + to.x) * by,
    };
  });
}

function sidesOf(corners: readonly Drawn[], round: number): string[] {
  return corners.map((corner, index) => {
    const next = corners[(index + 1) % corners.length] as Drawn;
    const after = corners[(index + 2) % corners.length] as Drawn;
    const [start, end, turned] = [
      towards(corner, next, round),
      towards(next, corner, round),
      towards(next, after, round),
    ];
    return `M${at(start)}L${at(end)}Q${at(next)} ${at(turned)}`;
  });
}

function pinked(corners: readonly Drawn[]): string {
  const teeth = corners.flatMap((corner, index) => {
    const next = corners[(index + 1) % corners.length] as Drawn;
    const long = Math.hypot(next.x - corner.x, next.y - corner.y);
    const count = Math.round(long / tooth.wide);
    const [right, down] = [(next.x - corner.x) / long, (next.y - corner.y) / long];
    return Array.from({ length: count }, (_, each) => {
      const [from, tip] = [(each * long) / count, ((each + 0.5) * long) / count];
      return [
        { x: corner.x + right * from, y: corner.y + down * from },
        {
          x: corner.x + right * tip + down * tooth.deep,
          y: corner.y + down * tip - right * tooth.deep,
        },
      ];
    }).flat();
  });
  return `M${teeth.map(at).join("L")}Z`;
}

function towards(from: Drawn, to: Drawn, by: number): Drawn {
  const long = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: from.x + ((to.x - from.x) * by) / long, y: from.y + ((to.y - from.y) * by) / long };
}

function at({ x, y }: Drawn): string {
  return `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`;
}
