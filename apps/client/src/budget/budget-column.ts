import { type Layout, sizes } from "../design/tokens";

/** How much room a list on a wide screen keeps before its lines, for the handles that add a line
 *  below one and move it. */
export const handleRoom =
  sizes.typing.handle.add + sizes.typing.handle.grip + sizes.typing.handle.gap;

/** Where the list lies across a wide view `width` points wide, with `before` points kept before
 *  it and the view's side margin after the breakdown beside it, and where the breakdown lies: each
 *  as wide as the device's at most and, together, in the middle of the view where they fit. */
export function budgetColumn(
  width: number,
  layout: Layout,
  before: number = layout.margin,
): { left: number; width: number; breakdown: { left: number; width: number } } {
  const device = layout.device === "desktop" ? "desktop" : "iPad";
  const gap = sizes.budget.gap[device];
  const list = sizes.budget.list[device];
  const breakdown = sizes.budget.breakdown[device];
  const room = Math.max(0, width - before - layout.margin - gap);
  const scale = Math.min(1, room / (list + breakdown));
  const listWidth = list * scale;
  const middle = (width - listWidth - gap - breakdown * scale) / 2;
  const left = Math.max(before, middle);
  return {
    left,
    width: listWidth,
    breakdown: { left: left + listWidth + gap, width: breakdown * scale },
  };
}
