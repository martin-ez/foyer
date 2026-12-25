import { AccessibilityInfo } from "react-native";

let asked = false;

const note = (reduced: boolean) => {
  asked = reduced;
};
AccessibilityInfo.isReduceMotionEnabled().then(note);
AccessibilityInfo.addEventListener("reduceMotionChanged", note);

/** Whether the person asked their device for less motion, so everything that would move is where
 *  it's going at once. */
export function movesAreInstant(): boolean {
  return asked;
}
