import type { ViewStyle } from "react-native";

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

/** Whether a view with these styles is scaled from its top-left corner, in place of its middle. */
export function isFromCorner({ transformOrigin }: Written): boolean {
  return typeof transformOrigin === "string" && /^0(px)? 0(px)?/.test(transformOrigin);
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
