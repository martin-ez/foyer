import { randomFrom } from "./random";

/** How wide and tall the box is that the outlines of a dab are drawn in. */
export const dabBox = 52;

const coats = 4;
const corners = 16;
const radii = { across: 21.5, down: 20.5 };
const uneven = { first: 2.1, further: 1.35 };

/** The outlines of a dab of paint, one for each of its coats, whose edges `seed` decides. Each coat's
 *  is less even than the one under it. */
export function dabOutlines(seed: string): string[] {
  const random = randomFrom(seed);
  return Array.from({ length: coats }, (_, coat) => {
    const by = uneven.first + coat * uneven.further;
    const off = () => (random() - 0.5) * by;
    return smooth(
      Array.from({ length: corners }, (_, corner) => {
        const turned = (corner / corners) * 2 * Math.PI;
        const x = dabBox / 2 + Math.cos(turned) * radii.across + off();
        const y = dabBox / 2 + Math.sin(turned) * radii.down + off();
        return [x, y] as const;
      }),
    );
  });
}

type Place = readonly [x: number, y: number];

function smooth(around: readonly Place[]): string {
  const written = ([x, y]: Place) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const halfway = (index: number) => {
    const [[x, y], [nextX, nextY]] = [at(index), at(index + 1)];
    return written([(x + nextX) / 2, (y + nextY) / 2]);
  };
  const at = (index: number): Place => around[index % around.length] ?? [0, 0];
  const curves = around.map((corner, index) => `Q${written(corner)} ${halfway(index)}`);
  return `M${halfway(around.length - 1)}${curves.join("")}z`;
}
