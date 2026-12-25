import type { ScrollViewProps, ViewStyle } from "react-native";

/** How a wheel turns with a finger: it stops with a row in its middle, and never turns what's
 *  around it. */
export const wheelLook: { scroller: ViewStyle; row: ViewStyle } = { scroller: {}, row: {} };

/** Props of a wheel whose rows are `height` tall, which it stops with one of in its middle. */
export function wheelStops(height: number): ScrollViewProps {
  return { snapToInterval: height, decelerationRate: "normal" };
}
