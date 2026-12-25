import type { ScrollViewProps, ViewStyle } from "react-native";

/** How a wheel turns with a finger: it stops with a row in its middle, and never turns what's
 *  around it. */
export const wheelLook = {
  scroller: {
    scrollSnapType: "y mandatory",
    overscrollBehavior: "contain",
    touchAction: "pan-y",
    cursor: "ns-resize",
  } as unknown as ViewStyle,
  row: { scrollSnapAlign: "center" } as unknown as ViewStyle,
};

/** Props of a wheel whose rows are `height` tall, which stops by its look alone in a browser. */
export function wheelStops(_height: number): ScrollViewProps {
  return {};
}
