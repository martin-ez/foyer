import { createContext, type ReactNode, use, useMemo } from "react";
import { type ImageStyle, StyleSheet, type TextStyle, type ViewStyle } from "react-native";
import { coloursIn, type Hue } from "./colours";
import { type Device, useDevice } from "./device";
import {
  alone,
  beside,
  columnSizes,
  columnSpacing,
  edges,
  lines,
  radii,
  sidebarSizes,
  sizes,
  spacing,
  type TextKind,
  textIn,
  watercolour,
} from "./tokens";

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
    alone: grown(alone, grow),
    /** How much of the page's top and bottom to keep clear, where its paint starts, and whether
     *  the device leaves no page under what it draws at the top, so that the paint has to meet a
     *  plain colour there. */
    edges: {
      top: Math.max(top, edges.top),
      bottom: Math.max(bottom, edges.bottom),
      paint: Math.min(0, Math.max(top, edges.top) - watercolour.under),
      isPlainAbove: top === 0,
    },
    /** The columns of a wide screen, and how much of its top and bottom stays clear around them, in
     *  whole points, so the lines around two columns meet. */
    beside: {
      ...grown(beside, (size) => Math.round(grow(size))),
      top: Math.max(top, beside.edge),
      bottom: Math.max(bottom, beside.edge),
    },
  };
}

const DesignContext = createContext(designFor(false, { textScale: 1, top: 0, bottom: 0 }));

/** Gives the views in it a design of their own, such as that of the column they're on. */
export function OwnDesign({ design, children }: { design: Design; children: ReactNode }) {
  return <DesignContext value={design}>{children}</DesignContext>;
}

const onColumns = new WeakMap<Design, Map<string, Design>>();

/** The design on a column of a wide screen: larger titles, a lower bar, nothing of the device's at
 *  its edges, and the paper of what's `level` levels inside a space of colour `hue`. */
export function designOnColumn(design: Design, hue: Hue, level: number): Design {
  const made = onColumns.get(design) ?? new Map<string, Design>();
  onColumns.set(design, made);
  const { colours, grow, scale } = design;
  const paper = colours.hues[hue].levels[level] ?? colours.paper;
  const known = made.get(paper);
  if (known) return known;
  const onColumn: Design = {
    ...design,
    colours: { ...colours, paper },
    text: textIn(colours, scale, "column"),
    sizes: { ...design.sizes, ...grown(columnSizes, grow) },
    spacing: { ...design.spacing, ...grown(columnSpacing, grow) },
    edges: { top: 0, bottom: design.beside.add, paint: 0, isPlainAbove: false },
  };
  made.set(paper, onColumn);
  return onColumn;
}

const ofDays = new WeakMap<Design, Design>();

/** The design of days side by side on a page that fills a phone: that of the same days on a column,
 *  whose words are smaller, for more of each name to fit. */
export function designOfDays(design: Design): Design {
  const { colours, grow, scale } = design;
  const { hour, shortBlock } = columnSizes;
  const { besideBlock, aboveBlock, aboveShortBlock } = columnSpacing;
  const made: Design = ofDays.get(design) ?? {
    ...design,
    text: textIn(colours, scale, "column"),
    sizes: { ...design.sizes, ...grown({ hour, shortBlock }, grow) },
    spacing: { ...design.spacing, ...grown({ besideBlock, aboveBlock, aboveShortBlock }, grow) },
  };
  ofDays.set(design, made);
  return made;
}

const onInks = new WeakMap<Design, Design>();

/** The design of what lies on ink, such as the name of somewhere that something held would go. */
export function designOnInk(design: Design): Design {
  const { colours } = design;
  const { onInk } = colours;
  const text = Object.entries(design.text).map(([kind, set]) => [kind, { ...set, color: onInk }]);
  const made: Design = onInks.get(design) ?? {
    ...design,
    colours: { ...colours, ink: onInk, label: onInk, past: onInk, strong: onInk },
    text: Object.fromEntries(text),
  };
  onInks.set(design, made);
  return made;
}

const withNames = new WeakMap<Design, Map<string, Design>>();

/** The design with words of `kind` in letters of `size`, on lines as much closer together. */
export function designWithNames(design: Design, kind: TextKind, size: number): Design {
  const made = withNames.get(design) ?? new Map<string, Design>();
  withNames.set(design, made);
  const key = `${kind} ${size}`;
  const known = made.get(key);
  if (known) return known;
  const set = design.text[kind];
  const share = size / Number(set.fontSize);
  const smaller = {
    ...set,
    fontSize: size,
    lineHeight: Number(set.lineHeight) * share,
    ...(set.letterSpacing ? { letterSpacing: Number(set.letterSpacing) * share } : {}),
  };
  const own: Design = { ...design, text: { ...design.text, [kind]: smaller } };
  made.set(key, own);
  return own;
}

const inSidebars = new WeakMap<Design, Design>();

/** The design in the list of the places and the spaces of a wide screen, whose rows are smaller. */
export function designInSidebar(design: Design): Design {
  const { colours, grow, scale } = design;
  const inSidebar = inSidebars.get(design) ?? {
    ...design,
    text: textIn(colours, scale, "sidebar"),
    sizes: { ...design.sizes, ...grown(sidebarSizes, grow) },
  };
  inSidebars.set(design, inSidebar);
  return inSidebar;
}

/** Gives the views in it the design, `dark` or light, at the size and shape the device has now. */
export function DesignProvider({ dark, children }: { dark: boolean; children: ReactNode }) {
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
