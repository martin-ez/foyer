import { type Cloth, sizeOfCloth, squaresOfCloth } from "@foyer/shared";
import { type ClothShape, clothShape } from "./cloth-shape";
import { type Colours, type Hue, mixed } from "./colours";
import { useDesign } from "./design";
import { Circle, Clipped, Group, Letters, Path } from "./drawing";
import { type Drawn, drawnSquare } from "./drawn-square";
import { families } from "./tokens";

/** Which of the eight colours of the puzzle's cloths one has, and with it which of four weaves. */
export type Dye = number;

const dyes: readonly Hue[] = ["berry", "teal", "ochre", "plum", "slate", "sage", "terracotta"];

/** The bands across every half square of each weave. They line up from cloth to cloth, so where two
 *  overlap, they cross. */
const weaves: readonly (readonly (readonly [from: number, tall: number])[])[] = [
  [
    [6, 13],
    [29, 13],
  ],
  [
    [4, 5],
    [13, 5],
    [22, 5],
    [36, 7],
  ],
  [[10, 26]],
  [
    [3, 6],
    [17, 14],
    [39, 6],
  ],
];
const repeats = drawnSquare / 2;
const threads = { each: repeats / 12, width: 0.9, opacity: 0.55 };
const shares = { between: 0.27, band: 0.7, bow: 0.45 };

const shapes = new Map<string, ClothShape>();

/** The outlines of a cloth. */
export function shapeOfCloth(cloth: Cloth): ClothShape {
  const shape = cloth.charAt(0);
  const known = shapes.get(shape);
  if (known) return known;
  const made = clothShape(squaresOfCloth(cloth));
  shapes.set(shape, made);
  return made;
}

/** A cloth without its hem, whose weave blends with what's under it when its view does. */
export function Weave({ cloth, dye }: { cloth: Cloth; dye: Dye }) {
  const { colours } = useDesign();
  const { edge } = shapeOfCloth(cloth);
  const { width, height } = sizeOfCloth(cloth);
  const isAcross = cloth.endsWith("-");
  const [long, tall] = isAcross ? [width, height] : [height, width];
  const own = colourOfDye(colours, dye);
  const between = mixed(colours.weft, own, shares.between);
  return (
    <>
      <Path d={edge} fill={between} />
      <Clipped to={edge}>
        <Group transform={isAcross ? "matrix(1 0 0 1 0 0)" : "matrix(0 1 1 0 0 0)"}>
          <Path
            d={bandsOf(dye, long * drawnSquare, tall * 2)}
            fill={mixed(colours.weft, own, shares.band)}
          />
          <Path
            d={threadsOf(long * drawnSquare, tall * drawnSquare)}
            stroke={between}
            strokeWidth={threads.width}
            strokeOpacity={threads.opacity}
            strokeLinecap="butt"
          />
        </Group>
      </Clipped>
    </>
  );
}

function bandsOf(dye: Dye, long: number, halves: number): string {
  const weave = weaves[dye % weaves.length] ?? [];
  return Array.from({ length: halves }, (_, half) =>
    weave.map(([from, tall]) => `M0 ${half * repeats + from}h${long}v${tall}h${-long}z`).join(""),
  ).join("");
}

function threadsOf(long: number, tall: number): string {
  const count = Math.round(long / threads.each);
  const at = (each: number) => Math.round((each * threads.each + 1) * 100) / 100;
  return Array.from({ length: count }, (_, each) => `M${at(each)} 0V${tall}`).join("");
}

/** The hem of a cloth, or one of the `parts` it's sewn in. */
export function Hem({ cloth, part }: { cloth: Cloth; part?: { of: number; at: number } }) {
  const { colours } = useDesign();
  const { hem } = shapeOfCloth(cloth);
  const sides = part
    ? hem.filter((_, side) => Math.floor((side * part.of) / hem.length) === part.at)
    : hem;
  return (
    <Path
      d={sides.join("")}
      stroke={colours.thread}
      strokeOpacity={0.95}
      strokeWidth={3.2}
      strokeDasharray="9 7"
    />
  );
}

/** The shadow under a cloth that doesn't lie on the board. */
export function ClothShadow({ cloth }: { cloth: Cloth }) {
  const { colours } = useDesign();
  return <Path d={shapeOfCloth(cloth).edge} fill={colours.closeShadow} />;
}

/** The outline a cloth leaves beside the board while it's away. */
export function ClothAway({ cloth }: { cloth: Cloth }) {
  const { colours } = useDesign();
  return (
    <Path
      d={shapeOfCloth(cloth).hem.join("")}
      stroke={colours.looseYarn}
      strokeWidth={5}
      strokeDasharray="14 12"
    />
  );
}

/** The dotted line where a held cloth would lie, in red where it doesn't fit. */
export function ClothLands({ cloth, dye, fits }: { cloth: Cloth; dye: Dye; fits: boolean }) {
  const { colours } = useDesign();
  const { edge, hem } = shapeOfCloth(cloth);
  return (
    <>
      {fits ? <Path d={edge} fill={colourOfDye(colours, dye)} fillOpacity={0.14} /> : null}
      <Path
        d={hem.join("")}
        stroke={fits ? colours.ink : colours.tooMany}
        strokeWidth={4}
        strokeDasharray="2 9"
      />
    </>
  );
}

const ties: Partial<Record<string, readonly [from: Drawn, to: Drawn]>> = {
  p: [
    { x: 80, y: 100 },
    { x: 220, y: 100 },
  ],
  q: [
    { x: 100, y: 80 },
    { x: 100, y: 220 },
  ],
  r: [
    { x: 80, y: 150 },
    { x: 220, y: 150 },
  ],
  s: [
    { x: 150, y: 80 },
    { x: 150, y: 220 },
  ],
  t: [
    { x: 80, y: 50 },
    { x: 220, y: 50 },
  ],
  u: [
    { x: 50, y: 80 },
    { x: 50, y: 220 },
  ],
};
const sags = 12;

/** The ribbon that ties the two patches of a cloth together, with its bow. Nothing for the others. */
export function Ribbon({ cloth, dye }: { cloth: Cloth; dye: Dye }) {
  const { colours } = useDesign();
  const [from, to] = ties[cloth.charAt(0)] ?? [];
  if (!from || !to) return null;
  const own = colourOfDye(colours, dye);
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const [right, down] = from.x === to.x ? [sags, 0] : [0, sags];
  const bend = `${(from.x + middle.x) / 2 + right} ${(from.y + middle.y) / 2 + down}`;
  return (
    <>
      <Path
        d={`M${from.x} ${from.y}Q${bend} ${middle.x} ${middle.y}T${to.x} ${to.y}`}
        stroke={own}
        strokeWidth={13}
      />
      {[from, to].map(({ x, y }) => (
        <Circle key={`${x},${y}`} cx={x} cy={y} r={3.5} fill={colours.thread} />
      ))}
      <Group transform={`translate(${middle.x} ${middle.y})`}>
        <Path d="M-3 4L-16 27M3 4L16 27" stroke={own} strokeWidth={9} />
        <Path
          d="M0 0C-12-20-32-20-32-3C-32 13-12 12 0 0C12-20 32-20 32-3C32 13 12 12 0 0Z"
          fill={mixed(colours.weft, own, shares.bow)}
          stroke={own}
          strokeWidth={6}
        />
        <Circle cx={0} cy={0} r={6} fill={own} />
      </Group>
    </>
  );
}

/** How far the seam around a finished blanket and its fringe reach past its squares. */
export const pastBlanket = { sides: 16, top: 12, bottom: 32 } as const;

/** One line of the seam around a finished blanket. */
export function Seam({ line }: { line: string }) {
  const { colours } = useDesign();
  return <Path d={line} stroke={colours.ink} strokeWidth={5} strokeDasharray="15 9" />;
}

/** How many threads hang from a square, and how tall their drawing is. */
export const fringe = { threads: 7, tall: 32 } as const;

/** The fringe that hangs from the bottom of a square, in the colour of its cloth, in a drawing as wide
 *  as the square. */
export function Fringe({ dye }: { dye: Dye }) {
  const { colours } = useDesign();
  const hangs = Array.from({ length: fringe.threads }, (_, each) => {
    const long = 17 + ((each * 7) % 5);
    return `M${11 + each * 13} 3q${each % 2 ? 3 : -3} 9 0 ${long}`;
  });
  return <Path d={hangs.join("")} stroke={colourOfDye(colours, dye)} strokeWidth={4} />;
}

/** The dotted line to cut the long cloth along, in a drawing 8 wide and 80 tall. */
export function CutLine() {
  const { colours } = useDesign();
  return <Path d="M4 2V78" stroke={colours.ink} strokeWidth={3.5} strokeDasharray="1 8" />;
}

/** How large the scissors are drawn, which turn around the middle. */
export const scissors = { width: 60, height: 60 } as const;

/** One of the two blades of the scissors, which point to the right. */
export function Blade({ isOther }: { isOther: boolean }) {
  const { colours } = useDesign();
  const drawn = { stroke: colours.strong, strokeWidth: 5 };
  const way = isOther ? -1 : 1;
  return (
    <Group transform={`translate(${scissors.width / 2} ${scissors.height / 2}) scale(1 ${way})`}>
      <Circle cx={-19} cy={10} r={8} {...drawn} />
      <Path d="M-12 5L22 -9" {...drawn} />
    </Group>
  );
}

/** How large a number of the puzzle is drawn, with its shadow and the ring around it. */
export const drawnNumber = { width: 60, height: 60, shadow: 2.5 } as const;

/** What a number lies on, with a ring around it for one that a held cloth is above. */
export function NumberDisc({ ring }: { ring: "ink" | "tooMany" | null }) {
  const { colours } = useDesign();
  const [x, y] = [drawnNumber.width / 2, drawnNumber.height / 2];
  return (
    <>
      <Circle cx={x} cy={y + drawnNumber.shadow} r={26} fill={colours.closeShadow} />
      <Circle cx={x} cy={y} r={26} fill={colours.thread} />
      {ring ? <Circle cx={x} cy={y} r={26} stroke={colours[ring]} strokeWidth={4} /> : null}
    </>
  );
}

/** How many cloths a square still waits for, or an exclamation mark for one with too many. */
export function NumberLeft({ left }: { left: number }) {
  const { colours } = useDesign();
  return (
    <Letters
      x={drawnNumber.width / 2}
      y={drawnNumber.height / 2 + 13}
      textAnchor="middle"
      fontFamily={families.gabarito}
      fontSize="37"
      fontWeight="600"
      fill={left < 0 ? colours.tooMany : colours.number}
    >
      {left < 0 ? "!" : left}
    </Letters>
  );
}

const picture = {
  cloth:
    "M4.230 3.700L17.920 2.020Q19.610 1.810 19.820 3.500L21.410 16.500L4.340 18.590L2.750 5.590Q2.540 3.900 4.230 3.700z",
  down: "M6.310 3.440L10.280 2.950L12.080 17.640L8.110 18.130z",
  across: "M2.980 7.480L20.050 5.380L20.540 9.350L3.460 11.450z",
  crossing: "M6.750 7.010L10.720 6.530L11.210 10.500L7.240 10.980z",
  fringe:
    "M4.440 18.580L4.560 21.590M8.660 18.060L9.270 21.010M12.880 17.550L12.990 20.550M17.100 17.030L17.710 19.980M21.310 16.510L21.430 19.520",
};

/** A small blanket whose bands cross, in a drawing of 24 by 24. */
export function BlanketPicture() {
  const { colours } = useDesign();
  const { ochre, slate, terracotta } = colours.hues;
  const line = { stroke: colours.ink, strokeWidth: 1.15 };
  return (
    <>
      <Path d={picture.fringe} {...line} />
      <Path d={picture.cloth} fill={ochre.own} />
      <Path d={picture.down} fill={slate.own} />
      <Path d={picture.across} fill={terracotta.own} />
      <Path d={picture.crossing} fill={colours.crossing} />
      <Path d={picture.cloth} {...line} />
    </>
  );
}

function colourOfDye(colours: Colours, dye: Dye): string {
  const hue = dyes[dye];
  return hue ? colours.hues[hue].own : colours.brownCloth;
}
