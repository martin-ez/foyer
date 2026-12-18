import { Dimensions, Keyboard } from "react-native";
import type { Shown } from "../design/edge-scroll";

/** The part of the window that shows, in its points from its top: above a keyboard along its foot,
 *  and all of it while the keyboard floats or is hidden. */
export function shownOfWindow(): Shown {
  const { height } = Dimensions.get("window");
  const keyboard = Keyboard.metrics();
  const docked = keyboard != null && keyboard.screenY + keyboard.height >= height - 1;
  return { top: 0, bottom: keyboard && docked ? Math.min(height, keyboard.screenY) : height };
}
