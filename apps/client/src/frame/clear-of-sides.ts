const clear = 8;

/** The widest something can be on a screen `screen` wide, clear of both its sides. */
export function widestOn(screen: number): number {
  return screen - 2 * clear;
}

/** The lowest the top of something `height` tall can be on a screen `screen` tall, clear of its
 *  foot. */
export function lowestOn(screen: number, height: number): number {
  return screen - clear - height;
}

/** Where the left side of something `width` wide goes, as near to `left` as it can be, clear of
 *  both sides of a screen `screen` wide. */
export function clearOfSides(
  left: number,
  { width, screen }: { width: number; screen: number },
): number {
  return Math.max(clear, Math.min(screen - clear - width, left));
}
