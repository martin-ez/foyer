import type { GestureResponderEvent } from "react-native";

/** How far down the screen someone pressed, or 0 when they did so without touching it. */
export function pressedAt(event: GestureResponderEvent): number {
  return pressPoint(event).y;
}

/** Where on the screen someone pressed, or its top left when they did so without touching it. */
export function pressPoint({ nativeEvent }: GestureResponderEvent): { x: number; y: number } {
  return { x: nativeEvent.pageX ?? 0, y: nativeEvent.pageY ?? 0 };
}
