import type { Track } from "./moved-look";
import { randomFrom } from "./random";
import { watercolour } from "./tokens";

/** What to leave of a painting: what's within its uneven `sides`, and of that, as much as `shows` says
 *  by the share of its height from its top. */
export type Trim = { sides?: Sides; shows?: Track };

/** How far in a painting's left and right sides are, in points, from its top to its bottom. */
export type Sides = { left: readonly number[]; right: readonly number[] };

const { across: usual, least, most, turns, apart } = watercolour.habit.edges;

/** The sides of a brushful of paint `across` points wide and `long` points long, which wander in and
 *  out as `seed` decides. */
export function unevenSides(
  seed: string,
  { across, long }: { across: number; long: number },
): Sides {
  const random = randomFrom(seed);
  const places = Math.max(2, Math.round(long / apart) + 1);
  const side = () => {
    let inwards = least + random() * (most - least);
    return Array.from({ length: places }, () => {
      const turned = inwards + (2 * random() - 1) * turns;
      inwards = Math.min(most, Math.max(least, turned));
      return (inwards * across) / usual;
    });
  };
  return { left: side(), right: side() };
}
