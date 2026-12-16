/** What a finger swiping along a line does: it follows how far the finger has gone sideways since
 *  it touched, then lets go. */
export type LineSwipe = {
  moved(across: number): void;
  ended(): void;
};

/** How far a finger moves, in points, before a swipe along a line takes it. */
export const swipeSlop = 10;
