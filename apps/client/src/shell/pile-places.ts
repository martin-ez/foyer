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

/** Where each of the cards in `pile` lies while the one at `lifting` lifts into the hand, from the
 *  fan across a view `width` points wide when it was `fanned`, or from the corner: lifted where it
 *  lay, while the others sink back into the corner. */
export function liftingPlaces(
  count: number,
  width: number,
  lifting: number,
  { fanned = false, cardWidth = pile.card.width }: { fanned?: boolean; cardWidth?: number } = {},
): CardPlace[] {
  const lifted = cardPlaces(count, width, { fanned, lifted: lifting, cardWidth })[lifting];
  const others = cardPlaces(count - 1, width, { cardWidth });
  return Array.from({ length: count }, (_, index) => {
    if (index === lifting && lifted) return lifted;
    return (
      others[index < lifting ? index : index - 1] ?? {
        left: 0,
        width: cardWidth,
        shows: 0,
        turn: 0,
      }
    );
  });
}

/** Where a card's top-left corner lies in a view `height` points tall, and how wide it is. */
export type CardBox = { left: number; top: number; width: number };

/** The box of a card lying at `place` in a view `height` points tall. */
export function cardBox(place: CardPlace, height: number): CardBox {
  return { left: place.left, top: height - place.shows, width: place.width };
}

/** How a paper as wide as a view `width` points wide lies, dragged between lying over the list,
 *  at 0, and its `card`, where its top lies at `card.top`: whole until it's past `shrinksFrom`, then
 *  shrinking towards its card, at whose top it's as small as the card and as far in. Null while it
 *  stays whole all the way. */
export function towardsCard(
  shrinksFrom: number | null,
  card: CardBox,
  width: number,
): { from: number; to: number; scale: number; left: number } | null {
  if (shrinksFrom === null || shrinksFrom >= card.top || width <= 0) return null;
  return { from: shrinksFrom, to: card.top, scale: card.width / width, left: card.left };
}

/** How a paper on the desk stands, to tell whose title the view shows. */
export type PaperStand = {
  /** Whether it's on its way back to the pile. */
  leaving: boolean;
  /** Whether it lies over the list, still. */
  resting: boolean;
  /** Whether a finger holds it, having taken it from where it lay over the list. */
  pulled: boolean;
  /** Whether a finger holds it at all. */
  held: boolean;
  /** Whether it would lie over the list again if let go of now. */
  wouldLie: boolean;
};

/** Which of the `papers` on the desk has its title in the view's title row: one lying over the
 *  list, or pulled from there but not yet past the point where it would go. Null for the list's. */
export function titledPaper(papers: readonly PaperStand[]): number | null {
  const titled = papers.findIndex((paper) =>
    paper.leaving ? false : paper.held ? paper.pulled && paper.wouldLie : paper.resting,
  );
  return titled < 0 ? null : titled;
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
