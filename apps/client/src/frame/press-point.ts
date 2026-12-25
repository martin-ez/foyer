import type { GestureResponderEvent } from "react-native";

/** How far down the screen someone pressed, or 0 when they did so without touching it. */
export function pressedAt({ nativeEvent }: GestureResponderEvent): number {
  return nativeEvent.pageY ?? 0;
}
