import { pile, sizes, spacing } from "../design/tokens";

/** The papers of `papers`, in their order, front first, that wait in the pile while `away` lie
 *  elsewhere, such as over the list or under a finger. */
export function pileOf<Paper>(papers: readonly Paper[], ...away: (Paper | null)[]): Paper[] {
  return papers.filter((paper) => !away.includes(paper));
}

/** Where a card lies: in from the view's left edge, how wide it is, how much of it shows above
 *  the view's foot, and how far it's turned, in degrees. */
export type CardPlace = { left: number; width: number; shows: number; turn: number };

/** Where each of `count` cards lies, front first: in the pile in the corner, `cardWidth` wide, or
 *  `fanned` out across a view `width` points wide, left to right, with the card at `lifted`, under
 *  a finger, higher than the others. */
export function cardPlaces(
  count: number,
  width: number,
  {
    fanned = false,
    lifted = null,
    cardWidth = pile.card.width,
  }: { fanned?: boolean; lifted?: number | null; cardWidth?: number } = {},
): CardPlace[] {
  const shown = (index: number, usual: number) => (index === lifted ? pile.fanned.lifted : usual);
  if (!fanned) {
    return pile.slots.slice(0, count).map(({ left, shows, turn }, index) => ({
      left,
      shows: shown(index, shows),
      turn,
      width: cardWidth,
    }));
  }
  const { inset, gap, pairGap, shows, middle, turns } = pile.fanned;
  const across = (width - 2 * inset - 2 * gap) / 3;
  if (count === 3) {
    return turns.three.map((turn, index) => ({
      left: inset + index * (across + gap),
      width: across,
      shows: shown(index, index === 1 ? middle : shows),
      turn,
    }));
  }
  const pair = count * across + (count - 1) * pairGap;
  const turned = count === 2 ? turns.two : [0];
  return Array.from({ length: count }, (_, index) => ({
    left: (width - pair) / 2 + index * (across + pairGap),
    width: across,
    shows: shown(index, shows),
    turn: turned[index] ?? 0,
  }));
}

/** The card under a finger `x` points in from the view's left edge: the nearest card, so that
 *  sliding along always lifts one. */
export function cardAt(x: number, places: readonly CardPlace[]): number | null {
  if (places.length === 0) return null;
  const distances = places.map(({ left, width }) => Math.abs(x - (left + width / 2)));
  return distances.indexOf(Math.min(...distances));
}

/** How far a list on a phone reaches below its last row, so that it scrolls clear of the pile and
 *  the capture button in the corners of its view. */
export const clearOfPile =
  Math.max(
    sizes.captureCorner.phone.bottom + sizes.capture.phone,
    ...pile.slots.map(({ shows }) => shows),
  ) + spacing.medium;
