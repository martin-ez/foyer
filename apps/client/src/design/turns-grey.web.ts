import type { TextStyle } from "react-native";

/** Turns words grey `after` that many milliseconds once they're to be `grey`: whether they take
 *  the grey tone now, and the style that has them turn. */
export function useTurnsGrey(grey: boolean, after: number): { isGrey: boolean; turns: TextStyle } {
  const turns = {
    transitionProperty: "color",
    transitionDuration: "160ms",
    transitionDelay: `${after}ms`,
  } as TextStyle;
  return { isGrey: grey, turns };
}
