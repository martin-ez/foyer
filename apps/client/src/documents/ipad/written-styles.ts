import type { ViewStyle } from "react-native";
import { curveAt } from "../design/curve";
import type { Curve } from "../design/tokens";

type Written = Record<string, unknown>;

/** What React Native calls a style that a browser calls `name`, such as `padding-right`. */
export function nameInReactNative(name: string): string {
  return name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

/** A style's `value`, as a page writes it on an element, in the words React Native takes. */
export function valueInReactNative(name: string, value: string): unknown {
  if (name === "transform") return transformOf(value);
  if (/^-?[\d.]+(px)?$/.test(value)) return Number.parseFloat(value);
  return value;
}

/** What React Native takes for a style `name` that nothing sets any more. */
export function unsetInReactNative(name: string): unknown {
  return name === "transform" ? [] : null;
}

/** Where a view lies and how it's scaled and turned, as a page writes it all in one transform:
 *  `[across, down, wide, tall, degrees]`. */
export function placeOf(transform: string): [number, number, number, number, number] {
  const [across = 0, down = 0] = numbersAfter("translate", transform);
  const [wide = 1, tall = wide] = numbersAfter("scale", transform);
  const [turned = 0] = numbersAfter("rotate", transform);
  return [across, down, wide, tall, turned];
}

/** Where a view lies in each frame of a move of `duration` milliseconds, five numbers a frame as
 *  `placeOf` gives them, and how much it shows. Keyframes that only say where it starts, where it
 *  ends and the curve between are filled in. */
export function framesOf(
  keyframes: readonly Keyframe[],
  duration: number,
): { places: number[]; shows: number[] } {
  const [first, last] = [keyframes[0], keyframes.at(-1)];
  if (!first || !last) return { places: [], shows: [] };
  const curve = curveIn(first.easing);
  const each = keyframes.map(numbersOf);
  const frames = curve ? between(numbersOf(first), numbersOf(last), curve, duration) : each;
  return {
    places: first.transform === undefined ? [] : frames.flatMap(([, ...place]) => place),
    shows: first.opacity === undefined ? [] : frames.map(([shows = 1]) => shows),
  };
}

/** Whether a view with these styles is scaled from its top-left corner, in place of its middle. */
export function isFromCorner({ transformOrigin }: Written): boolean {
  return typeof transformOrigin === "string" && /^0(px)? 0(px)?/.test(transformOrigin);
}

function numbersOf({ opacity, transform }: Keyframe): number[] {
  return [Number(opacity ?? 1), ...placeOf(String(transform ?? ""))];
}

const frameMilliseconds = 1000 / 60;

function between(from: number[], to: number[], curve: Curve, duration: number): number[][] {
  const count = Math.max(2, Math.ceil(duration / frameMilliseconds) + 1);
  return Array.from({ length: count }, (_, index) => {
    const gone = curveAt(curve, index / (count - 1));
    return from.map((start, each) => start + ((to[each] ?? start) - start) * gone);
  });
}

function curveIn(easing: string | undefined): Curve | null {
  const [x1, y1, x2, y2] = numbersAfter("cubic-bezier", easing ?? "");
  if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) return null;
  return [x1, y1, x2, y2];
}

function transformOf(value: string): ViewStyle["transform"] {
  const [translateX, translateY, scaleX, scaleY, turned] = placeOf(value);
  return [
    { translateX },
    { translateY: translateY + (numbersAfter("translateY", value)[0] ?? 0) },
    { rotate: `${turned}deg` },
    { scaleX },
    { scaleY },
  ];
}

function numbersAfter(name: string, transform: string): number[] {
  const inside = new RegExp(`\\b${name}\\(([^)]*)\\)`).exec(transform)?.[1];
  return inside === undefined ? [] : inside.split(",").map((each) => Number.parseFloat(each));
}
