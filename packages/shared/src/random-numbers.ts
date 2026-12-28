/** Gives a whole number from 0 up to, but not including, `count`. */
export type Below = (count: number) => number;

/** Random numbers that a seed alone decides, so they're the same on every device, whatever runs them:
 *  only whole numbers go into them. */
export function randomNumbersFrom(seed: string): Below {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  }
  return (count) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) % count;
  };
}
