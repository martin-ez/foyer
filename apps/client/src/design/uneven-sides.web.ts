import type { ViewStyle } from "react-native";
import { randomFrom } from "./random";

const steps = 14;

/** The style of paint whose upper and lower edges aren't quite straight, but up to `by` points
 *  further in, with shapes that `seed` decides. */
export function unevenSides(seed: string, by: number): ViewStyle | null {
  const random = randomFrom(seed);
  const across = Array.from({ length: steps + 1 }, (_, step) => `${(step / steps) * 100}%`);
  const inwards = () => `${(random() * by).toFixed(1)}px`;
  const upper = across.map((x) => `${x} ${inwards()}`);
  const lower = across.reverse().map((x) => `${x} calc(100% - ${inwards()})`);
  return { clipPath: `polygon(${[...upper, ...lower].join(", ")})` } as ViewStyle;
}
