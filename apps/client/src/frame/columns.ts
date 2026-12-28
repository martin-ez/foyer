import type { Design } from "../design/design";
import { calendarShares, widths } from "../design/tokens";
import { firstShown, lastOf, type Trail } from "./trail";

/** Where a column stands, in points from the window's left edge. */
export type ColumnBox = { left: number; width: number };

/** Where everything stands on a wide screen: whether the places and the spaces are listed by name
 *  or by their pictures alone, the levels that no longer fit, each a block from `blocksLeft` on, and
 *  the columns of the pages after `first` on the way there, that one included, on whole points. */
export type WideLayout = {
  menu: "names" | "pictures";
  blocks: { index: number; id: string }[];
  blocksLeft: number;
  first: number;
  columns: ColumnBox[];
};

/** How many documents a window `width` points wide shows side by side. */
export function fitOf(width: number): number {
  if (width < widths.two) return 1;
  return width < widths.three ? 2 : 3;
}

/** Where everything stands in a window `width` points wide that has the pages of `trail` open. When
 *  the last one `isWhole`, it has the whole width beside the menu. */
export function wideLayout(
  trail: Trail,
  width: number,
  beside: Design["beside"],
  isWhole: (id: string) => boolean,
): WideLayout {
  const fit = fitOf(width);
  const isAlone = isWhole(lastOf(trail).id);
  const first = firstShown(trail, fit, isAlone);
  const shown = trail.slice(first);
  const menu = fit === 3 && shown.length < 3 ? "names" : "pictures";
  const above = trail.slice(0, first).map(({ id }, index) => ({ index, id }));
  const blocks = isAlone ? [] : above.slice(1);
  const blocksLeft = menu === "names" ? beside.sidebar : beside.icons;
  const from = blocksLeft + (blocks.length > 0 ? beside.block + beside.gap : 0);
  const shares = shown.map(({ id }) =>
    id === "calendar" ? calendarShare(shown.length, width) : 1,
  );
  const apart = shown.map(({ way }, index) => (index > 0 && way === "link" ? beside.apart : 0));
  const between = beside.gap * (shown.length - 1) + sum(apart);
  const share = (width - beside.edge - from - between) / sum(shares);
  let left = from;
  const columns = shares.map((shareOf, index) => {
    left += apart[index] ?? 0;
    const end = left + share * shareOf;
    const box = { left: Math.round(left), width: Math.round(end) - Math.round(left) };
    left = end + beside.gap;
    return box;
  });
  return { menu, blocks, blocksLeft, first, columns };
}

/** Whether each of `columns` has room for a card at its foot. */
export function holdCards(columns: readonly ColumnBox[], beside: Design["beside"]): boolean {
  const least = beside.leastCard + 2 * beside.aroundFoot;
  return columns.every(({ width }) => width >= least);
}

function calendarShare(shown: number, width: number): number {
  if (shown === 1 || width <= calendarShares.from) return 1;
  return shown === 2 ? calendarShares.besideOne : calendarShares.besideTwo;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
