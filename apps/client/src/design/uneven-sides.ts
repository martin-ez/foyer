import type { ViewStyle } from "react-native";

/** The style of paint whose upper and lower edges aren't quite straight, with shapes that `seed`
 *  decides. The iPad cuts nothing out of a view, so its edges are straight there. */
export function unevenSides(_seed: string, _by: number): ViewStyle | null {
  return null;
}
