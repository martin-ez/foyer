/** Where something lies on the screen, in points from the frame's top-left corner. */
export type Frame = { x: number; y: number; width: number; height: number };

/** How a view the size of the frame lies once shrunk into the card at `card`: moved so its
 *  top-left corner is the card's, scaled down to the card's width, and cut off below at the card's
 *  height, given in the view's own points. */
export function shrunkInto(
  view: { width: number; height: number },
  card: Frame,
): { x: number; y: number; scale: number; height: number } {
  const scale = view.width > 0 ? card.width / view.width : 1;
  return { x: card.x, y: card.y, scale, height: scale > 0 ? card.height / scale : view.height };
}

/** The frame of a card `width` points wide and `tallness` times as tall, in the middle of a window
 *  of `size`, where a view shrinks before its card has been measured, or when it has none. */
export function middleFrame(
  size: { width: number; height: number },
  width: number,
  tallness: number,
): Frame {
  const height = width * tallness;
  return { x: (size.width - width) / 2, y: (size.height - height) / 2, width, height };
}

const fewestPointsIntoTheCard = 48;

/** How far a finger pulls down for the view, shrinking into its card as `shrunk` says, to go the
 *  whole way into it, so that the point it holds, `fingerY` points down the frame while the view
 *  is `share` of the way there, stays under it. Never fewer than 48 points, where the card lies
 *  barely below that point. */
export function pullIntoTheCard(
  shrunk: { y: number; scale: number },
  fingerY: number,
  share: number,
): number {
  const scaleNow = 1 + (shrunk.scale - 1) * share;
  const onTheView = scaleNow > 0 ? (fingerY - shrunk.y * share) / scaleNow : fingerY;
  return Math.max(fewestPointsIntoTheCard, shrunk.y + onTheView * (shrunk.scale - 1));
}

/** How far apart two touches are. */
export function spread(touches: readonly { pageX: number; pageY: number }[]): number {
  const [a, b] = touches;
  if (!a || !b) return 0;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}
