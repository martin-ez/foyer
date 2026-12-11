import { createContext, use } from "react";

/** The way out of the view in front to all the cards, which the view's title is the handle of. */
export type CardsHandle = {
  /** Takes the view out to all the cards, its card coming out of its paper into the row. */
  show: () => void;
  /** Takes hold of the view where a finger touched it at `since`, to pull its list down toward its
   *  card, once it has moved `dy` points down by `time`, in milliseconds. A view on its way there or
   *  back stops where it is. */
  hold: (dy: number, time: number, since: number) => void;
  /** Follows a pull down, `dy` points since the finger touched, at `time`. */
  pull: (dy: number, time: number) => void;
  /** Lets go of a pull at `time`: the view goes on out to the cards when it was pulled far or
   *  fast enough, and comes back otherwise, at the finger's speed. */
  letGo: (time: number) => void;
};

/** The handle of the view in front, given by the frame around the views. */
export const CardsHandleContext = createContext<CardsHandle | null>(null);

/** The handle of the view the calling component is in, or null outside the frame. */
export function useCardsHandle(): CardsHandle | null {
  return use(CardsHandleContext);
}
