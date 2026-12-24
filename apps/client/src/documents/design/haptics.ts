import { ImpactFeedbackStyle, impactAsync } from "expo-haptics";

/** Gives the finger a light tap, on a device that can. */
export function tapFinger() {
  impactAsync(ImpactFeedbackStyle.Light).catch(() => {});
}
