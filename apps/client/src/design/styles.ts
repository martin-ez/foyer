import { Platform, type TextStyle, useWindowDimensions, type ViewStyle } from "react-native";
import {
  boxShadow,
  cards,
  colours,
  depth,
  type Layout,
  layoutFor,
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

/** The states text can be in: done is faint, under the line drawn through a ticked task's title,
 *  off is faint, alert is red, chosen is heavier, reversed is paper on a filled mark, linked is the
 *  Pencil's blue, quiet is the labels' colour, and past, for a day or month gone by, is lighter. */
export const textState = {
  done: { color: colours.faint },
  off: { color: colours.faint },
  alert: { color: colours.red },
  chosen: { fontWeight: weights.semiBold },
  reversed: { color: colours.sticker },
  linked: { color: colours.blue },
  quiet: { color: colours.label },
  past: { color: colours.label, fontWeight: weights.light },
} as const satisfies Record<string, TextStyle>;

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

/** Something that cuts off whatever reaches past its edges, and that nothing scrolls, not even a
 *  browser bringing something inside it into view. */
export const clipped: ViewStyle = {
  overflow: Platform.OS === "web" ? ("clip" as string as ViewStyle["overflow"]) : "hidden",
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
