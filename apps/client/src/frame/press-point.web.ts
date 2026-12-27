import type { GestureResponderEvent } from "react-native";

/** How far down the window someone pressed, or 0 when they did so with a key. */
export function pressedAt(event: GestureResponderEvent): number {
  return pressPoint(event).y;
}

/** Where in the window someone pressed, or its top left when they did so with a key. */
export function pressPoint({ nativeEvent }: GestureResponderEvent): { x: number; y: number } {
  const { clientX, clientY } = nativeEvent as unknown as MouseEvent;
  return { x: clientX, y: clientY };
}
