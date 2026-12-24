import type { GestureResponderEvent } from "react-native";

/** How far down the window someone pressed, or 0 when they did so with a key. */
export function pressedAt({ nativeEvent }: GestureResponderEvent): number {
  return (nativeEvent as unknown as MouseEvent).clientY;
}
