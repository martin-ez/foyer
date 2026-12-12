/** Where a paper lies as it travels, in points across from its place `at` on a desk `deskWidth`
 *  wide: off the desk's left edge, at its place, and where it comes in from, off the desk's right
 *  edge, or, as the window's layout changes, where it lay before, `from` points across the desk,
 *  but no further right than the desk's edge. */
export function travelReach(
  at: { x: number; width: number },
  deskWidth: number,
  from: number | null,
): [number, number, number] {
  const { x, width } = at;
  const comes = from === null ? Math.max(deskWidth - x, width) : Math.min(from, deskWidth) - x;
  return [-(x + width), 0, comes];
}
