const asked =
  typeof window === "undefined" ? null : window.matchMedia("(prefers-reduced-motion: reduce)");

/** Whether the person asked their device for less motion, so everything that would move is where
 *  it's going at once. */
export function movesAreInstant(): boolean {
  return asked?.matches ?? false;
}
