import { Platform, type TextStyle, useWindowDimensions, type ViewStyle } from "react-native";
import { boxShadow, colours, depth, families, type Layout, layoutFor, liftedHold } from "./tokens";

/** Text Foyer prints, such as dates, labels and headings, in each of its weights. */
export const printed = {
  light: { fontFamily: families.printed, fontWeight: "300" },
  regular: { fontFamily: families.printed, fontWeight: "400" },
  medium: { fontFamily: families.printed, fontWeight: "500" },
  semiBold: { fontFamily: families.printed, fontWeight: "600" },
} as const satisfies Record<string, TextStyle>;

/** Text people typed, such as an item's title, in each of its weights. */
export const typed = {
  regular: { fontFamily: families.typed, fontWeight: "400" },
  medium: { fontFamily: families.typed, fontWeight: "500" },
  semiBold: { fontFamily: families.typed, fontWeight: "600" },
} as const satisfies Record<string, TextStyle>;

/** A field people type in: what they type, in the Pencil's black. */
export const field: TextStyle = { ...typed.regular, color: colours.black };

/** Something stuck to the paper, such as a sticker or a sheet. */
export const stuck: ViewStyle = { boxShadow: boxShadow(depth.stuck) };

/** Something held: raised, turned and a little larger, with a deeper shadow. */
export const lifted: ViewStyle = {
  boxShadow: boxShadow(depth.lifted),
  transform: [
    { translateY: -liftedHold.raise },
    { rotate: `${liftedHold.turn}deg` },
    { scale: liftedHold.scale },
  ],
};

/** A page lying on the surface. */
export const onSurface: ViewStyle = { boxShadow: boxShadow(depth.page) };

/** A view's title, at its size for the layout. */
export function titleStyle(layout: Layout): TextStyle {
  return {
    ...printed.medium,
    fontSize: layout.titleSize,
    lineHeight: Math.round(layout.titleSize * 1.1),
    color: colours.strong,
  };
}

/** The layout for the window as it is now, in the iPad app or on the web. */
export function useLayout(): Layout {
  const { width } = useWindowDimensions();
  return layoutFor(width, Platform.OS === "web" ? "web" : "iPad");
}
