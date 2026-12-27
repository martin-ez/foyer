import { useSyncExternalStore } from "react";
import { Dimensions, Keyboard, type KeyboardEvent, useWindowDimensions } from "react-native";
import { keyboardEvents } from "./keyboard-events";

const leastKeyboard = 120;

let height = 0;
let last = 0;
const followers = new Set<() => void>();

Keyboard.addListener(keyboardEvents.moves, moved);
Keyboard.addListener(keyboardEvents.goes, () => settle(0));

/** How much of the window's bottom the keyboard on the screen covers, in points: 0 without one. */
export function useKeyboardHeight(): number {
  return useSyncExternalStore(follow, look);
}

/** How tall the keyboard on the screen was the last time it was there, or 0 if it never was. */
export function lastKeyboardHeight(): number {
  return last;
}

/** How much of the window is over the keyboard on the screen, in points: all of it without one. */
export function useHeightOverKeyboard(): number {
  return useWindowDimensions().height - useKeyboardHeight();
}

/** Whether there's a keyboard on the screen now. */
export function isKeyboardShown(): boolean {
  return look() > 0;
}

function follow(changed: () => void): () => void {
  followers.add(changed);
  return () => followers.delete(changed);
}

function look(): number {
  return height;
}

function moved({ endCoordinates }: KeyboardEvent) {
  const covered = Math.round(Dimensions.get("window").height - endCoordinates.screenY);
  settle(covered < leastKeyboard ? 0 : covered);
}

function settle(now: number) {
  if (now === height) return;
  height = now;
  if (now > 0) last = now;
  for (const changed of followers) changed();
}
