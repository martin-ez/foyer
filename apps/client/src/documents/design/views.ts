import type { ViewStyle } from "react-native";

/** Clips what's in a view to it. Unlike "hidden", nothing can scroll a view with it, not even the
 *  browser bringing something inside it into sight. */
export const clipped = { overflow: "clip" } as unknown as ViewStyle;

/** Keeps a view laid out but out of sight. */
export const unseen = { visibility: "hidden" } as unknown as ViewStyle;

/** Grows and shrinks a view from its top-left corner. */
export const fromCorner: ViewStyle = { transformOrigin: "0 0" };

/** Lets a finger scroll a view up and down, and leaves its moves to the sides to Foyer. */
export const scrollsDown = { touchAction: "pan-y" } as unknown as ViewStyle;

/** Props that keep a view and all inside it from taking touches, clicks and the focus, and screen
 *  readers from reading it. */
export function inertWhen(inert: boolean): { inert?: true } {
  return inert ? { inert: true } : {};
}
