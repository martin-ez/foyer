import { Platform, type TextStyle, useWindowDimensions, type ViewStyle } from "react-native";
import {
  boxShadow,
  cards,
  colours,
  depth,
  type Layout,
  layoutFor,
  liftedHold,
  lines,
  radii,
  sizes,
  spacing,
  textLooks,
  textStyle,
  weights,
} from "./tokens";

/** Each kind of text, by what it is, as a style. */
export const text = Object.fromEntries(
  Object.entries(textLooks).map(([name, look]) => [name, textStyle(look)]),
) as Record<keyof typeof textLooks, TextStyle>;

/** The states text can be in, each changing one thing about its kind: done is faint and struck
 *  through, off is faint, alert is red, chosen is heavier, and reversed is set in paper on a filled
 *  mark. */
export const textState = {
  done: { color: colours.faint, textDecorationLine: "line-through" },
  off: { color: colours.faint },
  alert: { color: colours.red },
  chosen: { fontWeight: weights.semiBold },
  reversed: { color: colours.sticker },
} as const satisfies Record<string, TextStyle>;

/** A field people type in: a box with a ruled border, and what they type in the Pencil's black. */
export const field: TextStyle = {
  ...text.entry,
  borderColor: colours.rule,
  borderWidth: lines.hairline,
  paddingHorizontal: spacing.small,
  paddingVertical: spacing.extraSmall,
};

/** One of a set of choices, such as the views or the kinds of text, at least a touch target high. */
export const choice: ViewStyle = {
  minHeight: sizes.touchTarget,
  justifyContent: "center",
  paddingHorizontal: spacing.medium,
};

/** The chosen one of a set of choices. */
export const chosen: ViewStyle = { backgroundColor: colours.rule };

/** Choices joined in one ruled box. */
export const joinedChoices: ViewStyle = {
  flexDirection: "row",
  borderColor: colours.rule,
  borderWidth: lines.hairline,
  borderRadius: radii.sticker,
  overflow: "hidden",
};

/** Something stuck to the paper, such as a sticker or a sheet. */
export const stuck: ViewStyle = { boxShadow: boxShadow(depth.stuck) };

/** A notch cut into something stuck, such as an event's ticket: the shadow its edge casts into the
 *  notch, onto the paper under it. */
export const notchShade: ViewStyle = {
  boxShadow: boxShadow(depth.stuck.map((shadow) => ({ ...shadow, inset: true }))),
};

/** A sheet laid over a view, such as a panel or a question: sticker paper, stuck to the view. */
export const sheet: ViewStyle = {
  backgroundColor: colours.sticker,
  borderRadius: radii.sticker,
  ...stuck,
};

/** A panel across a view, under its bar, on sticker paper with a rule under it. */
export const band: ViewStyle = {
  backgroundColor: colours.sticker,
  borderBottomColor: colours.rule,
  borderBottomWidth: lines.hairline,
};

/** Something held: raised, turned and a little larger, with a deeper shadow. */
export const lifted: ViewStyle = {
  boxShadow: boxShadow(depth.lifted),
  transform: [
    { translateY: -liftedHold.raise },
    { rotate: `${liftedHold.turn}deg` },
    { scale: liftedHold.scale },
  ],
};

/** Text there for the checks to read, too small and clear for anyone to see. */
export const unseen: TextStyle = { fontSize: 1, color: "transparent", pointerEvents: "none" };

/** A page lying on the surface. */
export const onSurface: ViewStyle = { boxShadow: boxShadow(depth.page) };

/** A view's title, at its size for the layout. */
export function titleStyle(layout: Layout): TextStyle {
  return textStyle({ ...textLooks.title, size: layout.titleSize });
}

/** A person's initial, at its size on one of their marks. */
export function initialStyle(mark: keyof typeof sizes.person): TextStyle {
  return textStyle({ ...textLooks.initial, size: sizes.person[mark].initial });
}

/** A chip's initial on a card, at its size on a chip `width` points wide. */
export function cardInitialStyle(width: number): TextStyle {
  return textStyle({ ...textLooks.initial, size: width * cards.initial });
}

/** The layout for the window as it is now, in the iPad app or on the web. */
export function useLayout(): Layout {
  const { width } = useWindowDimensions();
  return layoutFor(width, Platform.OS === "web" ? "web" : "iPad");
}
