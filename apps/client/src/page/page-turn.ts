/** How far a finger moves, in screen points, before a drag on a page is a swipe or a pan. */
export const swipeAfterPoints = 8;

/** How fast a swipe let go turns the page however far it went, in screen points a millisecond. */
export const flickPointsPerMillisecond = 0.2;

/** Which way a page can turn: back to the page before, and on to the next. */
export type TurnsTo = { canGoBack: boolean; canGoOn: boolean };

/** How far a sideways swipe `dx` screen points long turns a page `width` points wide: on, from 0
 *  toward 1, as it goes left, and back, from 0 toward -1, as it goes right, where there's a page
 *  that way, and not at all where there isn't. */
export function swipedTurn(dx: number, width: number, to: TurnsTo): number {
  if (!(width > 0)) return 0;
  const turn = Math.min(1, Math.max(-1, -dx / width));
  if (turn > 0 && to.canGoOn) return turn;
  if (turn < 0 && to.canGoBack) return turn;
  return 0;
}

/** Where a page let go at `turn` while moving `velocity` screen points a millisecond sideways goes:
 *  on to the next page (1) or back to the one before (-1), once it's turned past halfway or flicked
 *  that way, and otherwise back to lying open (0). */
export function turnLetGo(turn: number, velocity: number): -1 | 0 | 1 {
  if (turn > 0) {
    const flicked = velocity < -flickPointsPerMillisecond;
    const pushedBack = velocity > flickPointsPerMillisecond;
    return flicked || (turn > 0.5 && !pushedBack) ? 1 : 0;
  }
  if (turn < 0) {
    const flicked = velocity > flickPointsPerMillisecond;
    const pushedBack = velocity < -flickPointsPerMillisecond;
    return flicked || (turn < -0.5 && !pushedBack) ? -1 : 0;
  }
  return 0;
}

/** How far a page is lifted off the desk around its bound edge, in degrees, while `across` of its
 *  width still lies across the desk seen from above: 0 lying flat, and 90 standing on its edge. */
export function leafAngle(across: number): number {
  return (Math.acos(Math.min(1, Math.max(0, across))) * 180) / Math.PI;
}

/** Points along a turn from 0 to 1, closer together where the leaf's angle changes fastest, for an
 *  animation to follow its curve between them. */
export const turnSteps: readonly number[] = [
  0, 0.01, 0.03, 0.06, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1,
];
