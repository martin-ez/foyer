import { createContext, use } from "react";

/** The way out of the view in front to all the cards, which the view's title is the handle of. */
export type CardsHandle = {
  /** Shrinks the view into its card, among all the cards. */
  show: () => void;
  /** Follows a pull down the title, `dy` points so far. */
  pull: (dy: number) => void;
  /** Lets go of a pull `dy` points down, moving down at `speed` points a millisecond: the view goes
   *  on into its card when it was pulled far or fast enough, and springs back otherwise. */
  letGo: (dy: number, speed: number) => void;
};

/** The handle of the view in front, given by the frame around the views. */
export const CardsHandleContext = createContext<CardsHandle | null>(null);

/** The handle of the view the calling component is in, or null outside the frame. */
export function useCardsHandle(): CardsHandle | null {
  return use(CardsHandleContext);
}
