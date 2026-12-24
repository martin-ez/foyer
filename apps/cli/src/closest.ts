/** Which of some names is closest to what someone typed: the one that takes the fewest letters to
 *  add, drop, change or swap. */
export function closest(typed: string, names: readonly string[]): string {
  const [first = "", ...others] = names;
  return others.reduce(
    (best, name) => (distance(typed, name) < distance(typed, best) ? name : best),
    first,
  );
}

/** How many letters to add, drop, change or swap to make one text the other. */
export function distance(one: string, other: string): number {
  let beforeLast: number[] = [];
  let last = Array.from({ length: other.length + 1 }, (_, count) => count);
  for (let i = 1; i <= one.length; i++) {
    const row = [i];
    for (let j = 1; j <= other.length; j++) {
      const isSame = one[i - 1] === other[j - 1];
      const isSwapped =
        i > 1 && j > 1 && one[i - 1] === other[j - 2] && one[i - 2] === other[j - 1];
      row[j] = Math.min(
        (row[j - 1] ?? 0) + 1,
        (last[j] ?? 0) + 1,
        (last[j - 1] ?? 0) + (isSame ? 0 : 1),
        isSwapped ? (beforeLast[j - 2] ?? 0) + 1 : Number.POSITIVE_INFINITY,
      );
    }
    beforeLast = last;
    last = row;
  }
  return last[other.length] ?? 0;
}
