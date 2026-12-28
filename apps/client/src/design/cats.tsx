import { cats } from "./colours";
import { useDesign } from "./design";
import { Circle, Group, Path } from "./drawing";

/** Where the black cat is drawn from the top left corner of its square, and how large its drawing
 *  is. */
export const blackCatInSquare = { left: 2, top: 47, width: 100, height: 60 } as const;

const black = {
  scale: 0.66,
  head: "M-25.500 -1C-26.500 -8-25 -13-24 -18L-26 -28.500L-21.800 -25.600L-21.300 -32.600L-9.500 -21.800Q0 -24 9.500 -21.800L21.500 -32.800Q25.500 -35 25.800 -30.500L24 -18C25 -13 26.500 -8 25.500 -1C24 11 12.500 16.500 0 16.500C-12.500 16.500-24 11-25.500 -1Z",
  ears: "M-20 -23L-12.500 -18.300Q-18.500 -16-21 -12ZM22.600 -27.500L12.500 -18.300Q18.500 -16 21 -12Z",
  body: "M-58 -1C-62 -9-55 -13-49 -14C-49 -30-36 -42-14 -46C-4 -49 6 -50 14 -50L20 -53.500L22.500 -49.600L29.500 -52L31 -48L38 -49L39 -45C44 -43 48 -40 51 -37C64 -24 65 -7 57 0Q0 3-58 -1Z",
  tail: "M57 -13C70 -2 58 5 40 4C24 3 16 5 7 -3",
  paws: "M-48 -1C-49 -5-47 -8-43 -9M-30 0C-31 -5-28 -8-24 -9",
  leg: "M30 -5C27 -17 34 -26 44 -26",
  back: "M4 -43.500C20 -46 36 -42 45 -33",
  brow: "M-14 -14.500Q-9 -18-3 -18.500",
  headAt: "translate(-29 -34)",
  faceAt: "translate(-29 -33)",
  lid: "M-5.900 .600Q-3.500 -4 1.500 -4.800Q5.600 -4.800 6 -1.800Q5.600 4 .400 4.500Q-4.300 4.500-5.900 .600Z",
  eyesApart: 10.5,
};

/** The black cat, slick, with a nick in one ear, which lies awake at the bottom of its square. */
export function BlackCat() {
  const { colours } = useDesign();
  const { ear, line } = cats.black;
  const fur = colours.blackFur;
  const edge = { stroke: colours.catEdge, strokeWidth: 5.5 };
  const at = `translate(${49 - blackCatInSquare.left} ${97 - blackCatInSquare.top})`;
  return (
    <Group transform={`${at} scale(${black.scale})`}>
      <Path d={black.tail} stroke={colours.catEdge} strokeWidth={13} />
      <Path d={black.body} {...edge} />
      <Path d={black.head} transform={black.headAt} {...edge} />
      <Path d={black.body} fill={fur} />
      <Path d={black.paws} stroke={line} strokeOpacity={0.7} strokeWidth={1.6} />
      <Path d={black.back} stroke={cats.glint} strokeOpacity={0.3} strokeWidth={2.6} />
      <Path d={black.leg} stroke={line} strokeOpacity={0.5} strokeWidth={1.6} />
      <Path d={black.tail} stroke={line} strokeWidth={10} />
      <Path d={black.tail} stroke={fur} strokeWidth={7.6} />
      <Group transform={black.headAt}>
        <Path d={black.head} fill={fur} stroke={line} strokeOpacity={0.55} strokeWidth={1.2} />
        <Path d={black.ears} fill={ear} fillOpacity={0.75} />
        <Path d={black.brow} stroke={cats.glint} strokeOpacity={0.3} strokeWidth={2.4} />
      </Group>
      <Group transform={black.faceAt}>
        <Eyes lid={black.lid} apart={black.eyesApart} of={cats.black} />
        <Muzzle of={cats.black} />
      </Group>
    </Group>
  );
}

/** How large the orange cat is drawn, from the top left corner of the two squares it lies on, and
 *  where its body ends, which stays where it is as it breathes. */
export const orangeCat = { width: 200, height: 110, top: 1, foot: 92 } as const;

type Tuft = readonly [x: number, y: number, tall: number];

const orange = {
  body: tufted(
    [
      [46, 90, 3],
      [38, 76, 4],
      [44, 58, 5],
      [54, 42, 6],
      [66, 31, 7],
      [80, 23, 6],
      [95, 18, 7],
      [111, 16, 6],
      [127, 18, 7],
      [142, 23, 6],
      [155, 31, 7],
      [165, 42, 6],
      [172, 55, 6],
      [174, 69, 5],
      [170, 84, 3],
      [150, 91, 2],
      [120, 92, 2],
      [84, 92, 2],
    ],
    0.8,
  ),
  tail: tufted(
    [
      [158, 50, 6],
      [172, 55, 7],
      [183, 66, 7],
      [186, 79, 7],
      [178, 90, 6],
      [163, 96, 6],
      [146, 98, 5],
      [128, 98, 6],
      [110, 97, 6],
      [93, 95, 6],
      [78, 91, 7],
      [68, 84, 7],
      [80, 76, 6],
      [96, 70, 7],
      [113, 67, 6],
      [130, 66, 6],
      [144, 61, 5],
    ],
    0.8,
  ),
  tip: tufted(
    [
      [110, 97, 6],
      [93, 95, 6],
      [78, 91, 7],
      [68, 84, 7],
      [80, 76, 6],
      [96, 70, 4],
      [97, 78, -5],
      [105, 84, -5],
      [102, 91, -4],
    ],
    0.8,
  ),
  ruff: tufted(
    Array.from({ length: 21 }, (_, each): Tuft => {
      const turned = 1.2 + (each / 21) * Math.PI * 2;
      return [Math.cos(turned) * 26, 1 + Math.sin(turned) * 18, 6];
    }),
    0.6,
  ),
  head: "M-21 -3C-22.500 -12-21.500 -22-20.500 -30Q-20 -33.500-17 -31.200L-7.500 -23.200Q0 -25 7.500 -23.200L17 -31.200Q20 -33.500 20.500 -30C21.500 -22 22.500 -12 21 -3C19.500 9.500 9.500 15.500 0 15.500C-9.500 15.500-19.500 9.500-21 -3Z",
  ears: "M-17.300 -25.500L-10.600 -19.600Q-15.500 -17-17.600 -12.500ZM17.300 -25.500L10.600 -19.600Q15.500 -17 17.600 -12.500Z",
  tufts:
    "M-13.500 -18Q-19 -21-23.500 -27M-14.500 -16Q-20 -18-25 -22.500M-15.500 -14Q-20 -15-24.500 -17.500M13.500 -18Q19 -21 23.500 -27M14.500 -16Q20 -18 25 -22.500M15.500 -14Q20 -15 24.500 -17.500",
  bodyStripes: "M92 24Q99 34 96 47M112 21Q120 32 117 46M132 24Q140 35 136 49M150 34Q156 43 152 53",
  tailStripes:
    "M172 66Q177 78 168 87M154 72Q159 81 152 90M135 74Q139 82 134 90M118 75Q121 82 117 89",
  headStripes:
    "M0 -21v6M-4.500 -20.500l.500 5M4.500 -20.500l-.500 5M-9 -18.500l1.500 4.500M9 -18.500l-1.500 4.500M-20.500 2l4.500 .500M20.500 2l-4.500 .500",
  brows: "M-9.500 -8.500q3 -2 5.500 .500M9.500 -8.500q-3 -2-5.500 .500",
  cheeks:
    "M-11.500 9C-10 3-3 2.500 0 6.500C3 2.500 10 3 11.500 9C9.500 14 4 15.500 0 15.500C-4 15.500-9.500 14-11.500 9Z",
  shadow: "M34 95a78 6 0 1 0 156 0a78 6 0 1 0-156 0",
  lid: "M-5.700 -.200Q-4 -5 .500 -5.200Q5.400 -5 5.800 -.800Q5.200 4.200 0 4.500Q-4.800 4.300-5.700 -.200Z",
  shut: "M-14.500 -1.500q4.800 4.600 9.600 0M4.900 -1.500q4.800 4.600 9.600 0",
  eyesApart: 9.5,
};

/** Under the orange cat: its shadow, and the edge around its body and its tail. */
export function OrangeCatUnder() {
  const { colours } = useDesign();
  return (
    <>
      <Path d={orange.shadow} fill={cats.shade} fillOpacity={0.14} />
      <Path d={orange.body + orange.tail} stroke={colours.catEdge} strokeWidth={5} />
    </>
  );
}

/** The body of the orange cat, which breathes. */
export function OrangeCatBody() {
  const { fur, soft } = cats.orange;
  return (
    <>
      <Path d={orange.body} fill={fur} />
      <Path d={orange.bodyStripes} stroke={soft} strokeWidth={5} />
    </>
  );
}

/** The tail of the orange cat, which lies around it. */
export function OrangeCatTail() {
  const { fur, dark, soft, pale } = cats.orange;
  return (
    <>
      <Path d={orange.tail} fill={fur} stroke={dark} strokeWidth={1.8} />
      <Path d={orange.tailStripes} stroke={soft} strokeWidth={4} />
      <Path d={orange.tip} fill={pale} />
    </>
  );
}

/** The head of the orange cat, asleep on its tail, or up once it's awake. */
export function OrangeCatHead({ isAwake }: { isAwake: boolean }) {
  const { colours } = useDesign();
  const { fur, ear, pale, dark, line } = cats.orange;
  const edge = { stroke: colours.catEdge, strokeWidth: 5 };
  return (
    <Group transform={isAwake ? "translate(52 58)" : "translate(52 64) rotate(-7)"}>
      <Path d={orange.ruff} {...edge} />
      <Path d={orange.head} transform="scale(1.120)" {...edge} />
      <Path d={orange.ruff} fill={fur} />
      <Group transform="scale(1.120)">
        <Path d={orange.head} fill={fur} />
        <Path d={orange.ears} fill={ear} />
        <Path d={orange.tufts} stroke={pale} strokeWidth={1.5} />
        <Path d={orange.headStripes} stroke={dark} strokeWidth={1.9} />
        <Path d={orange.brows} stroke={pale} strokeWidth={2} />
        <Path d={orange.cheeks} fill={pale} />
        <Group transform="translate(0 1)">
          {isAwake ? (
            <Eyes lid={orange.lid} apart={orange.eyesApart} of={cats.orange} />
          ) : (
            <Path d={orange.shut} stroke={line} strokeWidth={2.4} />
          )}
          <Muzzle of={cats.orange} />
        </Group>
      </Group>
    </Group>
  );
}

type OfCat = (typeof cats)["black" | "orange"];

const sides = [-1, 1] as const;

function Eyes({ lid, apart, of: { eye, rim } }: { lid: string; apart: number; of: OfCat }) {
  return sides.map((side) => (
    <Group key={side} transform={`translate(${side * apart} -1) scale(${side} 1)`}>
      <Path d={lid} fill={eye} stroke={rim} strokeWidth={1.5} />
      <Path
        d="M-2.600 .300a2.300 3.900 0 1 0 4.600 0a2.300 3.900 0 1 0-4.600 0"
        fill={cats.pupil}
      />
      <Circle cx={side * -1.3} cy={-1.3} r={1} fill={cats.glint} />
    </Group>
  ));
}

function Muzzle({ of: { nose, line, hair } }: { of: OfCat }) {
  return (
    <>
      <Path d="M-2.900 5.800h5.800L0 9.300z" fill={nose} stroke={nose} strokeWidth={1.4} />
      <Path
        d="M0 9.500v1.700M-4.200 12.300q2.900 1.900 4.200-1.100q1.300 3 4.200 1.100"
        stroke={line}
        strokeWidth={1.6}
      />
      <Path
        d="M-14 7.500L-29 4.500M-14 10.500L-28 12.500M14 7.500L29 4.500M14 10.500L28 12.500"
        stroke={hair}
        strokeWidth={1.2}
      />
    </>
  );
}

/** An outline in tufts of fur, through points that say how tall the tuft after each stands, and how
 *  far along to the next one it leans. */
function tufted(points: readonly Tuft[], leans: number): string {
  const at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const tufts = points.map(([x, y, tall], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length] as Tuft;
    const long = Math.hypot(nextX - x, nextY - y) || 1;
    const [outX, outY] = [((nextY - y) / long) * tall, (-(nextX - x) / long) * tall];
    const [tipX, tipY] = [x + (nextX - x) * leans + outX, y + (nextY - y) * leans + outY];
    const up = at(x + (tipX - x) * 0.42 + outX * 0.45, y + (tipY - y) * 0.42 + outY * 0.45);
    const down = at(
      tipX + (nextX - tipX) * 0.5 + outX * 0.1,
      tipY + (nextY - tipY) * 0.5 + outY * 0.1,
    );
    return `Q${up} ${at(tipX, tipY)}Q${down} ${at(nextX, nextY)}`;
  });
  const [x, y] = points[0] as Tuft;
  return `M${at(x, y)}${tufts.join("")}Z`;
}
