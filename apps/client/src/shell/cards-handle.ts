import { createContext, use } from "react";
import type { Place } from "../cards/card-contents";
import type { Finger } from "../design/touches";

/** The way out of the view in front to all the cards, which the view's title is the handle of. */
export type CardsHandle = {
  /** Takes the view out to all the cards, its card coming out of its paper into the row. */
  show: () => void;
  /** Takes hold of the view under `finger`, to pull its list down toward its card, as the finger
   *  is at `time`, in milliseconds. A view on its way there or back stops where it is. */
  hold: (finger: Finger, time: number) => void;
  /** Follows a pull down as `finger` is at `time`. Pulled past its let-go point and still held,
   *  the cards are laid out and the row follows the finger sideways. */
  pull: (finger: Finger, time: number) => void;
  /** Lets go of a pull at `time`: the view goes on out to the cards when it was pulled far or
   *  fast enough, and comes back otherwise, at the finger's speed. Once the row has followed the
   *  finger to another card, that card opens. */
  letGo: (time: number) => void;
  /** Opens `place` at once, from a keyboard: the cards show for a moment as its view prints. */
  jumpTo: (place: Place) => void;
};

/** The handle of the view in front, given by the frame around the views. */
export const CardsHandleContext = createContext<CardsHandle | null>(null);

/** The handle of the view the calling component is in, or null outside the frame. */
export function useCardsHandle(): CardsHandle | null {
  return use(CardsHandleContext);
}

/** How the row of all the cards moves under a finger that pulled a view's title past its let-go
 *  point and still holds on. */
export type RowUnderFinger = {
  /** The finger takes hold of the row as it is at `time`. */
  grip: (finger: Finger, time: number) => void;
  /** The finger moves along the row. */
  slide: (finger: Finger, time: number) => void;
  /** The finger goes back above the let-go point: the row goes back to the card it came from. */
  back: () => void;
  /** The finger lets go at `time`: gives whether a card opens, the one the finger chose. */
  letGo: (time: number) => boolean;
};

/** Where the frame finds the row of all the cards that a finger holds: the row says how it moves
 *  under the finger with `take`, while it's shown. */
export class HeldRow {
  #row: RowUnderFinger | null = null;

  /** The row the finger moves, while one is shown. */
  get row(): RowUnderFinger | null {
    return this.#row;
  }

  /** Makes `row` the one the finger moves, or none. Gives a way to stop it being that row. */
  take(row: RowUnderFinger): () => void {
    this.#row = row;
    return () => {
      if (this.#row === row) this.#row = null;
    };
  }
}
