import type { PaletteLying } from "../../modules/foyer-ink";

/** How far iPadOS's palette, lying at `lying`, reaches up over its window's foot, in points: from
 *  its top down while that's in the window's lowest third, as across the foot or tucked into a
 *  corner there, else 0, as while hidden, tucked into a top corner or along a side. */
export function paletteOverFoot(lying: PaletteLying | null): number {
  if (!lying || lying.y < (lying.windowHeight * 2) / 3) return 0;
  return Math.max(0, lying.windowHeight - lying.y);
}
