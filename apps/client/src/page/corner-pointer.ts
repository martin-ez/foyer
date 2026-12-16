import type { RefObject } from "react";
import type { HostInstance } from "react-native";

/** The views around a page's corner that a pointer comes near: a box whose top right corner is
 *  the page's, the button, and the switcher that takes its place. */
export type CornerViews = {
  corner: RefObject<HostInstance | null>;
  button: RefObject<HostInstance | null>;
  switcher: RefObject<HostInstance | null>;
};

/** Whether this screen is used by touch, with no pointer to come near a page's corner: on the iPad,
 *  always, since the app hears neither a trackpad's pointer nor the Pencil hovering. */
export function touchFirst(): boolean {
  return true;
}

/** Whether the view `target` took the focus from the keyboard, rather than from a press: on the
 *  iPad, only a keyboard gives a button the focus. */
export function focusedByKeyboard(_target: unknown): boolean {
  return true;
}

/** Gives the keyboard's focus to the paper chosen in `switcher`: on the iPad, which keeps it on the
 *  button, nothing. */
export function focusChosen(_switcher: RefObject<HostInstance | null>): void {}

/** Tells `onPointed` whether a pointer or the Pencil hovering is within `reach` of the page's
 *  corner, or of the switcher while it's `open`, and whether it's over the button, each time that
 *  changes. On the iPad, which hears no hovering, never. */
export function useCornerPointer(
  _views: CornerViews,
  _open: boolean,
  _reach: number,
  _onPointed: (near: boolean, over: boolean) => void,
): void {}
