/** How far a finger moves, in screen points, before a drag on a page is a swipe or a pan. */
export const swipeAfterPoints = 8;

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
