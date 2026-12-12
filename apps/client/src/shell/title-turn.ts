import { createContext, use } from "react";
import type { Animated } from "react-native";

/** How a view's title row turns into another's, where two lie one over the other, as a phone's
 *  list's and the paper laid over it. */
export type TitleTurn = {
  /** From 0, risen and faded, to 1, in its place. */
  shown: Animated.Value;
  /** How far to move it to keep it in place while what it's drawn in is pulled away under it. */
  held: Animated.AnimatedInterpolation<number> | null;
  /** How far to move it across to keep it in place while what it's drawn in travels sideways. */
  heldAcross?: Animated.AnimatedInterpolation<number> | null;
  /** Hears where its bottom lies in what it's drawn in. */
  onBottom?: (bottom: number) => void;
};

/** How the title rows inside turn, given by what lays one view's paper over another's. */
export const TitleTurnContext = createContext<TitleTurn | null>(null);

/** How the calling title row turns, or null where it always shows. */
export function useTitleTurn(): TitleTurn | null {
  return use(TitleTurnContext);
}
