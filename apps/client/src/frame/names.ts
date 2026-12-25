/** The names of the pages above that fit in the bar, in order, with `folded` the ones that don't,
 *  which go under a "…" after the first. */
export type FittingNames<Name> = { first: Name | null; folded: Name[]; last: Name[] };

/** Fits names into `room`: the first and the last always stay, and the ones after the first fold
 *  away until the rest fit. `widthOf` gives a name's width, `gap` is what goes between two, and
 *  `fold` how wide the "…" is. */
export function fitNames<Name>(
  names: Name[],
  {
    room,
    gap,
    fold,
    widthOf,
  }: {
    room: number;
    gap: number;
    fold: number;
    widthOf: (name: Name) => number;
  },
): FittingNames<Name> {
  const [first, ...rest] = names;
  if (first === undefined) return { first: null, folded: [], last: [] };
  const width = (count: number) =>
    widthOf(first) +
    (count > 0 ? gap + fold : 0) +
    rest.slice(count).reduce((sum, name) => sum + gap + widthOf(name), 0);
  let count = 0;
  while (count < rest.length - 1 && width(count) > room) count += 1;
  return { first, folded: rest.slice(0, count), last: rest.slice(count) };
}
