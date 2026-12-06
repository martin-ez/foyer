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

/** The share of a pull down taken so far, from 0 to 1, when the finger has moved `dy` points down
 *  a frame `height` points tall: half its height takes the view all the way into its card. */
export function pulledShare(dy: number, height: number): number {
  if (height <= 0) return 0;
  return Math.min(Math.max(dy / (height / 2), 0), 1);
}

/** Whether a pull let go at `share` of the way, moving down at `speed` points a millisecond, goes
 *  on into the card, rather than springing back. */
export function goesOnIntoTheCard(share: number, speed: number): boolean {
  if (speed > 0.5) return true;
  if (speed < -0.5) return false;
  return share > 0.3;
}

/** How far apart two touches are. */
export function spread(touches: readonly { pageX: number; pageY: number }[]): number {
  const [a, b] = touches;
  if (!a || !b) return 0;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}
