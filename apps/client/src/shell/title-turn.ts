import { createContext, use } from "react";
import type { Animated } from "react-native";

/** How a view's title row turns into another's, where two lie one over the other, as a phone's
 *  list's and the paper laid over it: `shown`, from 0, risen and faded, to 1, in its place;
 *  `held`, how far to move it to keep it in its place while what it's drawn in is pulled away
 *  under it; and `onBottom`, which hears where its bottom lies in what it's drawn in. */
export type TitleTurn = {
  shown: Animated.Value;
  held: Animated.AnimatedInterpolation<number> | null;
  onBottom?: (bottom: number) => void;
};

/** How the title rows inside turn, given by what lays one view's paper over another's. */
export const TitleTurnContext = createContext<TitleTurn | null>(null);

/** How the calling title row turns, or null where it always shows. */
export function useTitleTurn(): TitleTurn | null {
  return use(TitleTurnContext);
}
