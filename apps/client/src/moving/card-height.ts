import { lowestOn } from "../frame/clear-of-sides";

const from = { below: 10, above: 18, stays: 24 };

/** Says how far down a wide screen the card of what's held goes, from how far down the mouse or the
 *  finger is: under it, but always whole on the screen. Near the foot, where a finger would cover it,
 *  it goes over the finger, and stays there until the finger is well clear of the foot. */
export function cardHeight(byMouse: boolean, scale: number) {
  let isOver = false;
  return (y: number, { card, screen }: { card: number; screen: number }): number => {
    const under = y + from.below * scale;
    const lowest = lowestOn(screen, card);
    if (byMouse) return Math.min(under, lowest);
    isOver = under > lowest - (isOver ? from.stays * scale : 0);
    return isOver ? y - from.above * scale - card : under;
  };
}
