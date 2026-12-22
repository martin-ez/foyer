import { createContext, type ReactNode, use, useMemo } from "react";
import {
  type ImageStyle,
  StyleSheet,
  type TextStyle,
  useColorScheme,
  type ViewStyle,
} from "react-native";
import { coloursIn } from "./colours";
import { type Device, useDevice } from "./device";
import { edges, lines, radii, sizes, spacing, textIn } from "./tokens";

/** Everything views are drawn with, as this device has it: in the light or the dark, as large as
 *  the person has text set, and clear of what the device draws at the screen's edges. */
export type Design = ReturnType<typeof designFor>;

/** The design in the dark or not, as `device` has it. */
export function designFor(dark: boolean, { textScale: scale, top, bottom }: Device) {
  const grow = (size: number) => Math.round(size * scale * 100) / 100;
  const colours = coloursIn(dark);
  return {
    dark,
    scale,
    /** A size of a view's own, such as a panel's width, grown with the text. */
    grow,
    colours,
    text: textIn(colours, scale),
    spacing: grown(spacing, grow),
    sizes: grown(sizes, grow),
    radii: grown(radii, grow),
    lines: { ...grown(lines, grow), hair: lines.hair },
    /** How much of the screen's top and bottom to keep clear. */
    edges: { top: Math.max(top, edges.top), bottom: Math.max(bottom, edges.bottom) },
  };
}

const DesignContext = createContext(designFor(false, { textScale: 1, top: 0, bottom: 0 }));

/** Gives the views in it the design as this device has it, following the device as it changes. */
export function DesignProvider({ children }: { children: ReactNode }) {
  const dark = useColorScheme() === "dark";
  const device = useDevice();
  const design = useMemo(() => designFor(dark, device), [dark, device]);
  return <DesignContext value={design}>{children}</DesignContext>;
}

/** The design as this device has it. */
export function useDesign(): Design {
  return use(DesignContext);
}

/** A hook that gives the styles `make` makes of the design, made once for each design. */
export function stylesFrom<Styles extends Record<string, ViewStyle | TextStyle | ImageStyle>>(
  make: (design: Design) => Styles,
): () => Styles {
  const made = new WeakMap<Design, Styles>();
  return () => {
    const design = useDesign();
    const styles = made.get(design) ?? StyleSheet.create<Styles>(make(design));
    made.set(design, styles);
    return styles;
  };
}

function grown<Name extends string>(
  values: Record<Name, number>,
  grow: (size: number) => number,
): Record<Name, number> {
  const entries = Object.entries(values) as [Name, number][];
  return Object.fromEntries(entries.map(([name, size]) => [name, grow(size)])) as Record<
    Name,
    number
  >;
}
