import type { TextProps, TextStyle, ViewProps, ViewStyle } from "react-native";
import { keepsTyping } from "../ipad/taps";

/** Clips what's in a view to it. */
export const clipped: ViewStyle = { overflow: "hidden" };

/** Clips what's in a view at its sides alone, which the iPad can't: nothing there reaches past
 *  them. */
export const sidesClipped: ViewStyle = {};

/** Clips what's in a view to it, and lays out words in it as tall as they are even so. Within a
 *  height of its own, iPadOS lays out only the lines that fit, and cuts the last between letters. */
export const clippedWhole: ViewStyle = { overflow: "scroll" };

/** Keeps a view laid out but out of sight. */
export const unseen: ViewStyle = { opacity: 0 };

/** Leaves out what a field says, where words drawn under it say it in its place. */
export const wordless: TextStyle = { color: "transparent" };

/** Lays a field of many lines exactly over the same words, laid out under it. */
export function overWords(): ViewStyle {
  return { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 };
}

/** Leaves a view to screen readers alone. */
export const onlySpoken: ViewStyle = {
  position: "absolute",
  width: 1,
  height: 1,
  overflow: "hidden",
  opacity: 0.02,
};

/** Rounds a view's corners by less than anyone can see, for browsers alone. */
export const hardlyRounded: ViewStyle = {};

/** Keeps a view that fades on a layer of its own, for browsers alone. */
export const onOwnLayer: ViewStyle = {};

/** Grows and shrinks a view from its top-left corner. */
export const fromCorner: ViewStyle = { transformOrigin: "0 0" };

/** Lets a finger scroll a view up and down, and leaves its moves to the sides to Foyer. */
export const scrollsDown: ViewStyle = {};

/** Leaves every move of a finger or a mouse on a view to Foyer, for browsers alone. */
export const leavesMoves: ViewStyle = {};

/** Props that keep a view and all inside it from taking touches and the focus, and screen readers
 *  from reading it. */
export function inertWhen(inert: boolean): ViewProps {
  return inert ? { pointerEvents: "none", accessibilityElementsHidden: true } : {};
}

/** Props that have screen readers say a view is a picture, and what it shows. */
export function saidAsPicture(shows: string): ViewProps {
  return { accessible: true, role: "img", "aria-label": shows };
}

/** Props that have screen readers say words in the language they're in, such as "es". */
export function saidIn(language: string): TextProps {
  return { accessibilityLanguage: language };
}

/** Opens with a key what has the role of a link, which iPadOS does by itself. */
export function opensWithEnter(_: () => void): ViewProps {
  return {};
}

/** Turns with a key what has another role than a button's, which iPadOS does by itself. */
export function turnsWithSpace(_: () => void): ViewProps {
  return {};
}

/** Has a screen reader's press on a view do what its key does. Fingers have something of their own do
 *  that. */
export function pressedByReader(press: () => void): ViewProps {
  return { onAccessibilityTap: press };
}

/** Has the ring around what the keyboard is on go around this part of it instead, for browsers
 *  alone: iPadOS draws its own. */
export function ringed(_: { close?: boolean } = {}): ViewProps {
  return {};
}

/** Has the ring around what the keyboard is on stay within it, for browsers alone. */
export function ringedWithin(): ViewProps {
  return {};
}

/** Takes a finger from what it pressed once a swipe `holds` it, so that nothing is tapped as it's
 *  lifted. */
export function takesFinger(holds: () => boolean): ViewProps {
  return { onMoveShouldSetResponderCapture: holds };
}

/** Keeps the caret where it is when a finger presses a view, as a tool does that works on the words
 *  someone is typing. */
export const keepsCaret: ViewProps = keepsTyping;

/** Lets taps through words to what's under them, but those on a link, when they have some. */
export function tappedThrough(hasLinks: boolean): ViewStyle {
  return hasLinks ? {} : { pointerEvents: "none" };
}
