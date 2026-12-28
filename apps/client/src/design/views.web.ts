import {
  StyleSheet,
  type TextProps,
  type TextStyle,
  type ViewProps,
  type ViewStyle,
} from "react-native";

/** Clips what's in a view to it. Unlike "hidden", nothing can scroll a view with it, not even the
 *  browser bringing something inside it into sight. */
export const clipped = { overflow: "clip" } as unknown as ViewStyle;

/** Clips what's in a view at its sides alone. */
export const sidesClipped = { overflowX: "clip" } as unknown as ViewStyle;

/** Clips what's in a view to it, and lays out words in it as tall as they are even so, as browsers
 *  do by themselves. */
export const clippedWhole: ViewStyle = clipped;

/** Keeps a view laid out but out of sight. */
export const unseen = { visibility: "hidden" } as unknown as ViewStyle;

/** Leaves out what a field says, where words drawn under it say it in its place. */
export const wordless: TextStyle = { color: "transparent" };

/** Lays a field of many lines exactly over the same words, laid out under it. Apple's browsers keep a
 *  little room at the sides of a field's words, so it reaches out by as much. */
export function overWords(): ViewStyle {
  const sides = CSS.supports("-webkit-touch-callout", "none") ? -sidesOnApple : 0;
  return {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: sides,
    right: sides,
    width: `calc(100% + ${-2 * sides}px)`,
    height: "100%",
  } as unknown as ViewStyle;
}

const sidesOnApple = 3;

/** Leaves a view to screen readers alone. */
export const onlySpoken = {
  position: "absolute",
  width: 1,
  height: 1,
  overflow: "clip",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
} as unknown as ViewStyle;

/** Rounds a view's corners by less than anyone can see. Without it, a browser takes a view in one
 *  colour as solid, and can draw a black line under it while it changes size. */
export const hardlyRounded: ViewStyle = { borderRadius: 0.5 };

/** Keeps a view that fades on a layer of its own, never painted into the page. Without it, Safari can
 *  leave a shadow behind on the page once what casts it moves away. */
export const onOwnLayer = { willChange: "opacity" } as unknown as ViewStyle;

/** Grows and shrinks a view from its top-left corner. */
export const fromCorner: ViewStyle = { transformOrigin: "0 0" };

/** Lets a finger scroll a view up and down, and leaves its moves to the sides to Foyer. */
export const scrollsDown = { touchAction: "pan-y" } as unknown as ViewStyle;

/** Leaves every move of a finger or a mouse on a view to Foyer: the page neither scrolls nor selects
 *  anything with it. */
export const leavesMoves = { touchAction: "none", userSelect: "none" } as unknown as ViewStyle;

/** Props that keep a view and all inside it from taking touches, clicks and the focus, and screen
 *  readers from reading it. */
export function inertWhen(inert: boolean): { inert?: true } {
  return inert ? { inert: true } : {};
}

/** Props that have screen readers say a view is a picture, and what it shows. */
export function saidAsPicture(shows: string): ViewProps {
  return { role: "img", "aria-label": shows };
}

/** Props that have screen readers say words in the language they're in, such as "es". */
export function saidIn(language: string): TextProps {
  return { lang: language } as TextProps;
}

/** Opens with Enter what has the role of a link. React Native for Web leaves the key to the
 *  browser there, which only follows real links. */
export function opensWithEnter(open: () => void): Pick<ViewProps, "onKeyDown"> {
  return {
    onKeyDown: ({ nativeEvent }) => {
      if (nativeEvent.key === "Enter") open();
    },
  };
}

/** Turns with Space what has another role than a button's, such as a switch's or a choice's. React
 *  Native for Web leaves the key to the browser there, which scrolls the page. */
export function turnsWithSpace(turn: () => void): Pick<ViewProps, "onKeyDown"> {
  return {
    onKeyDown: (event) => {
      if (event.nativeEvent.key !== " ") return;
      event.preventDefault();
      if (!(event.nativeEvent as unknown as KeyboardEvent).repeat) turn();
    },
  };
}

/** Has a screen reader's press on a view do what its key does. Fingers and the mouse have something
 *  of their own do that. */
export function pressedByReader(press: () => void): ViewProps {
  return {
    onClick: ({ detail }: { detail: unknown }) => {
      if (detail === 0) press();
    },
  } as unknown as ViewProps;
}

/** Has the ring around what the keyboard is on go around this part of it instead, and touch it when
 *  it's `close` to others. It has to be right inside what takes the focus. */
export function ringed({ close = false } = {}): ViewProps {
  return { dataSet: { ringed: close ? "close" : "" } } as ViewProps;
}

/** Has the ring around what the keyboard is on stay within it, for one that reaches the edges of its
 *  page, which would cut the ring off. When something in it would cover the ring, it goes on a part
 *  over that, right inside what takes the focus. */
export function ringedWithin(): ViewProps {
  return { dataSet: { ringed: "within" } } as ViewProps;
}

/** Takes a finger from what it pressed once a swipe holds it, which a browser does by the swipe's
 *  own handlers. */
export function takesFinger(_: () => boolean): ViewProps {
  return {};
}

/** Keeps the caret where it is when a mouse or a finger presses a view, as a tool does that works on
 *  the words someone is typing. */
export const keepsCaret = {
  onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
} as ViewProps;

/** Lets taps through words to what's under them, but those on a link, when they have some. */
export function tappedThrough(_: boolean): ViewStyle {
  return styles.through;
}

const styles = StyleSheet.create({ through: { pointerEvents: "none" } });
