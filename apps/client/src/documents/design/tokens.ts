import type { TextStyle } from "react-native";
import type { Colours } from "./colours";

/** How fast a move goes at each moment: the two handles of a cubic Bézier curve. */
export type Curve = readonly [x1: number, y1: number, x2: number, y2: number];

/** How long a move takes, in milliseconds, and its curve. */
export type Pace = { duration: number; curve: Curve };

/** The curves things move on. */
export const curves = {
  /** Quick off the mark and soft at the end, for every move but one. */
  settle: [0.2, 0.8, 0.3, 1],
  /** Gentler at the start, so the eye can follow an item growing into its page. */
  open: [0.3, 0.15, 0.1, 1],
  /** For what fades or is drawn, and stays where it is. */
  fade: [0, 0, 0.58, 1],
} satisfies Record<string, Curve>;

/** How things move. */
export const paces = {
  /** An item growing into its page. */
  open: { duration: 420, curve: curves.open },
  /** A page shrinking back into its item. */
  back: { duration: 360, curve: curves.open },
  /** A page sliding over the one with the link to it, and off it again. */
  link: { duration: 320, curve: curves.settle },
  /** The page sliding aside for the menu. */
  menu: { duration: 300, curve: curves.settle },
  /** A card or a dialog coming or going. */
  small: { duration: 140, curve: curves.fade },
  /** A page coming or going without moving. */
  fade: { duration: 200, curve: curves.fade },
  /** A message rising into place. */
  message: { duration: 200, curve: curves.settle },
  /** The title taking its place in the bar. */
  bar: { duration: 200, curve: curves.fade },
  /** A tick being drawn. */
  tick: { duration: 220, curve: curves.fade },
  /** One line of words being crossed out. */
  crossOut: { duration: 160, curve: curves.fade },
  /** A ticked item's dab growing richer. */
  richer: { duration: 900, curve: curves.fade },
} satisfies Record<string, Pace>;

/** How long a message stays, in milliseconds. */
export const messageStays = 5000;

const gabarito = { family: "Gabarito", grown: 0.51 / 0.488 };
const shantell = { family: "Shantell Sans", grown: 0.49 / 0.494 };

/** The names of the fonts' families, as the fonts are loaded under. */
export const families = { gabarito: gabarito.family, shantell: shantell.family };

type Set = {
  face: typeof gabarito;
  size: number;
  line: number;
  weight: 400 | 450 | 500 | 600 | 700;
  colour: keyof Colours & ("ink" | "onInk" | "strong" | "label");
  closerLetters?: number;
};

const kinds = {
  /** The app's name, where someone signs in. */
  appName: { face: gabarito, size: 58, line: 62, weight: 700, colour: "ink", closerLetters: 0.025 },
  /** The app's name, in the menu. */
  wordmark: { face: gabarito, size: 26, line: 30, weight: 700, colour: "ink", closerLetters: 0.02 },
  /** The title of a place or a space. */
  placeTitle: {
    face: gabarito,
    size: 38,
    line: 42,
    weight: 700,
    colour: "ink",
    closerLetters: 0.015,
  },
  /** The title of an item's page. */
  itemTitle: {
    face: gabarito,
    size: 29,
    line: 34,
    weight: 700,
    colour: "ink",
    closerLetters: 0.01,
  },
  /** Beside a place's title, such as the day. */
  besideTitle: { face: gabarito, size: 16, line: 22, weight: 400, colour: "label" },
  heading: { face: gabarito, size: 21, line: 27, weight: 600, colour: "ink" },
  smallHeading: { face: gabarito, size: 18, line: 24, weight: 600, colour: "ink" },
  /** The name of an item in a list. */
  item: { face: gabarito, size: 16, line: 22, weight: 500, colour: "ink" },
  /** An amount of money, at the end of an item's row. */
  amount: { face: gabarito, size: 16, line: 22, weight: 400, colour: "ink" },
  /** Under an item's name, and the smallest anything is written. */
  detail: { face: gabarito, size: 13, line: 20, weight: 400, colour: "label" },
  /** The line under an item's title, which says when it is and where it lives. */
  facts: { face: gabarito, size: 15, line: 24, weight: 400, colour: "label" },
  /** Longer text, as someone wrote it. */
  text: { face: shantell, size: 16, line: 26, weight: 450, colour: "strong" },
  /** The menu's rows. */
  menuRow: { face: gabarito, size: 17, line: 22, weight: 500, colour: "ink" },
  /** The page's title once it's in the bar. */
  barTitle: { face: gabarito, size: 18, line: 24, weight: 600, colour: "ink" },
  /** The names of the pages above, in the bar. */
  above: { face: gabarito, size: 15, line: 22, weight: 500, colour: "label" },
  /** What a button says. */
  button: { face: gabarito, size: 15, line: 22, weight: 600, colour: "ink" },
  /** What a button with a page to itself says. */
  largeButton: { face: gabarito, size: 17, line: 24, weight: 600, colour: "ink" },
  /** The first letter of someone's name, on the colour of their pen. */
  initial: { face: gabarito, size: 17, line: 20, weight: 700, colour: "onInk" },
  /** The question a dialog asks. */
  question: { face: gabarito, size: 20, line: 26, weight: 600, colour: "ink" },
  /** What a message says. */
  message: { face: gabarito, size: 15, line: 20, weight: 500, colour: "onInk" },
} satisfies Record<string, Set>;

/** A kind of words. */
export type TextKind = keyof typeof kinds;

/** How each kind of words is set, in `colours`, `scale` times as large as usual. Each
 *  family is drawn a little larger than its size says, so that both look the same size. */
export function textIn(colours: Colours, scale: number): Record<TextKind, TextStyle> {
  const styles = Object.entries(kinds).map(([kind, set]: [string, Set]) => [
    kind,
    {
      fontFamily: set.face.family,
      fontSize: set.size * set.face.grown * scale,
      lineHeight: set.line * scale,
      fontWeight: set.weight,
      color: colours[set.colour],
      fontVariant: ["lining-nums"],
      ...(set.closerLetters ? { letterSpacing: -set.closerLetters * set.size * scale } : {}),
    },
  ]);
  return Object.fromEntries(styles);
}

/** The spaces between things. */
export const spacing = {
  /** Between a page's edge and what's on it. */
  page: 20,
  /** Between an item's mark and its name. */
  mark: 12,
  /** Between a title's mark, or a picture in the menu, and its words. */
  largeMark: 13,
  /** Above and below an item in a list. */
  row: 9,
  /** Above longer text, and below it. */
  text: 6,
  /** Above a heading. */
  heading: 16,
  /** Between two things that belong together. */
  close: 6,
  /** Between two things side by side. */
  beside: 10,
  /** Around what's in a card. */
  card: 18,
  /** Around what's in a dialog. */
  dialog: 22,
  /** From the screen's edges to a card or a message over the page. */
  edge: 14,
  /** Below the last thing on a page, so the add button never covers it. */
  pageEnd: 76,
} as const;

/** The sizes of what people touch and of marks. */
export const sizes = {
  /** The smallest thing anyone can touch. */
  touch: 44,
  /** A row of the menu. */
  menuRow: 48,
  /** The button that adds. */
  add: 58,
  /** A button with a page to itself. */
  largeButton: 52,
  /** Each of a few choices side by side. */
  choice: 38,
  /** The round mark of someone in the household. */
  person: 30,
  /** What slides along a slider, and the groove it slides in, which a bar fills too. */
  knob: 16,
  groove: 8,
  /** The dot that says something needs a look. */
  dot: 9,
  /** The mark in front of an item. */
  mark: 22,
  /** The mark in front of an item's title. */
  titleMark: 24,
  /** The bar at the top of a page, under what the device draws there. */
  bar: 51,
  /** From the bar's bottom to the page's title. */
  underBar: 22,
  /** How wide the menu is. */
  menu: 306,
} as const;

/** How much of the screen's top and bottom stays clear on a device that draws nothing there. */
export const edges = { top: 8, bottom: 20 } as const;

/** How round corners are. */
export const radii = {
  /** The page as it slides aside for the menu. */
  page: 20,
  /** Panels and cards. */
  card: 20,
  /** Dialogs. */
  dialog: 22,
  /** A short list over the page. */
  list: 16,
  /** Rows of the menu. */
  row: 11,
  /** Messages. */
  message: 14,
  /** Buttons, which are fully round. */
  button: 26,
} as const;

/** How thick lines are. */
export const lines = {
  /** Edges and rules. */
  hair: 1,
  /** The mark in front of an item. */
  mark: 1.8,
  /** Pictures on buttons. */
  icon: 1.8,
  /** Pictures in the menu. */
  menuIcon: 1.7,
  /** Pictures on buttons that need to stand out, such as the way back. */
  strong: 2,
  /** The arrow at the end of a row that leads to a page. */
  leading: 2.2,
  /** Pictures between words, which are small. */
  small: 3,
  /** A mark that's a picture, such as an event's own icon. */
  itemIcon: 1.9,
  /** The mark of a document, and the fold in its corner. */
  page: 1.7,
  fold: 1.5,
  /** The mark of something with a day, and the rings that hold its leaf. */
  leaf: 1.6,
  leafRings: 1.8,
  /** The lines that say there's more inside an item. */
  moreInside: 1.4,
  /** A tick. */
  tick: 2.4,
  /** Words crossed out. */
  crossOut: 1.9,
  /** Around what the keyboard is on. */
  focus: 2,
} as const;

/** How much of each thing's paint shows. */
export const watercolour = {
  /** How wide and tall the paint of a place is drawn, and an item's dab, on a screen whose device
   *  keeps `under` points at its top. */
  band: { width: 390, height: 190 },
  dab: { width: 210, height: 130 },
  under: 47,
  /** How rich an item's dab is, and the second one over it once the item is ticked. */
  open: { boost: 0.5, core: 0 },
  ticked: { boost: 0.75, core: 0.13 },
} as const;
