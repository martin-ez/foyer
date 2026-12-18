/** How far to move something `width` wide, whose left end is `left` across a screen `screen`
 *  wide, to keep its right end `edge` inside the screen's: left only, and never past `edge` in
 *  from the screen's left, so it never moves at all when it already starts that near it. */
export function shiftOntoScreen(left: number, width: number, screen: number, edge: number): number {
  const over = left + width - (screen - edge);
  if (over <= 0) return 0;
  return Math.max(-over, Math.min(0, edge - left));
}
