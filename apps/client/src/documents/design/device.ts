import { useMemo } from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const smallest = 0.8;
const largest = 2;

/** What the design follows of the device: how many times larger than usual the person has text set,
 *  from 0.8 to 2, and how much of the screen's `top` and `bottom` the device keeps for itself. */
export type Device = { textScale: number; top: number; bottom: number };

/** The device Foyer runs on, followed as it changes. */
export function useDevice(): Device {
  const { fontScale } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const textScale = Math.min(largest, Math.max(smallest, Math.round(fontScale * 100) / 100));
  return useMemo(() => ({ textScale, top, bottom }), [textScale, top, bottom]);
}
