const clear = 8;

/** The widest something can be on a screen `screen` wide, clear of both its sides. */
export function widestOn(screen: number): number {
  return screen - 2 * clear;
}

/** Where the left side of something `width` wide goes, as near to `left` as it can be, clear of
 *  both sides of a screen `screen` wide. */
export function clearOfSides(
  left: number,
  { width, screen }: { width: number; screen: number },
): number {
  return Math.max(clear, Math.min(screen - clear - width, left));
}
