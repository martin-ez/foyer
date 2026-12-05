import { Platform, type TextStyle, useWindowDimensions, type ViewStyle } from "react-native";
import {
  boxShadow,
  colours,
  depth,
  families,
  type Layout,
  layoutFor,
  liftedHold,
  lines,
  radii,
  sizes,
  spacing,
  type TextLook,
  textLooks,
  weights,
} from "./tokens";

/** A kind of text as a style. */
export function textStyle(look: TextLook): TextStyle {
  return {
    fontFamily: families[look.family],
    fontWeight: weights[look.weight],
    fontSize: look.size,
    color: colours[look.colour],
    ...(look.lineHeight === undefined
      ? null
      : { lineHeight: Math.round(look.size * look.lineHeight) }),
    ...(look.letterSpacing === undefined
      ? null
      : { letterSpacing: look.size * look.letterSpacing }),
    ...(look.capitals ? { textTransform: "uppercase" } : null),
  };
}

/** Each kind of text, by what it is, as a style. */
export const text = Object.fromEntries(
  Object.entries(textLooks).map(([name, look]) => [name, textStyle(look)]),
) as Record<keyof typeof textLooks, TextStyle>;

/** Text Foyer prints in each of its weights, to set text of one kind in another weight. */
export const printed = {
  light: { fontFamily: families.printed, fontWeight: weights.light },
  regular: { fontFamily: families.printed, fontWeight: weights.regular },
  medium: { fontFamily: families.printed, fontWeight: weights.medium },
  semiBold: { fontFamily: families.printed, fontWeight: weights.semiBold },
} as const satisfies Record<string, TextStyle>;

/** A field people type in: a box with a ruled border, and what they type in the Pencil's black. */
export const field: TextStyle = {
  ...text.field,
  borderColor: colours.rule,
  borderWidth: lines.border,
  paddingHorizontal: spacing.small,
  paddingVertical: spacing.smaller,
};

/** One of a set of choices, such as the views or the kinds of text, at least a touch target high. */
export const choice: ViewStyle = {
  minHeight: sizes.touchTarget,
  justifyContent: "center",
  paddingHorizontal: spacing.large,
};

/** The chosen one of a set of choices. */
export const chosen: ViewStyle = { backgroundColor: colours.rule };

/** Choices joined in one ruled box. */
export const joinedChoices: ViewStyle = {
  flexDirection: "row",
  borderColor: colours.rule,
  borderWidth: lines.border,
  borderRadius: radii.corner,
  overflow: "hidden",
};

/** Something stuck to the paper, such as a sticker or a sheet. */
export const stuck: ViewStyle = { boxShadow: boxShadow(depth.stuck) };

/** A sheet laid over a view, such as a panel or a question: sticker paper, stuck to the view. */
export const sheet: ViewStyle = {
  backgroundColor: colours.sticker,
  borderRadius: radii.corner,
  ...stuck,
};

/** A panel across a view, under its bar, on sticker paper with a rule under it. */
export const band: ViewStyle = {
  backgroundColor: colours.sticker,
  borderBottomColor: colours.rule,
  borderBottomWidth: lines.border,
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

/** The layout for the window as it is now, in the iPad app or on the web. */
export function useLayout(): Layout {
  const { width } = useWindowDimensions();
  return layoutFor(width, Platform.OS === "web" ? "web" : "iPad");
}
