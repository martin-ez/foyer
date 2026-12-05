import type { TextBlockKind } from "@foyer/shared";
import type { TextStyle } from "react-native";

/** The colours Foyer is drawn in: its paper, what it prints, and what people write. */
export const colours = {
  /** The surface behind pages and lists. */
  surface: "#ECE6DA",
  /** A page's paper. */
  page: "#FBF8F1",
  /** Stickers, and the sheets laid over a view. */
  sticker: "#FFFDF8",
  /** The days of other months, shaded on a month's page. */
  shade: "#F4F0E8",
  /** Rules and lines Foyer prints. */
  rule: "#DDD5C7",
  /** Labels and the second lines of items. */
  label: "#6E675C",
  /** Headings, titles and anything Foyer prints to stand out. */
  strong: "#3D3830",
  /** Hours and faint marks, such as an unticked box or a task that's done. */
  faint: "#8C8477",
  /** The Ink and capture buttons, and the titles of items in lists. */
  dark: "#2B2823",
  /** What Foyer says it refused or couldn't do. */
  refused: "#A33A2E",
  /** The Pencil's black, and what people type on pages and in fields. */
  black: "#1F1D1A",
  /** The Pencil's blue. */
  blue: "#2255AA",
  /** The Pencil's red, which also marks today and now. */
  red: "#B0302A",
  /** The dimming behind a question that waits for an answer. */
  dimmed: "rgba(43, 40, 35, 0.3)",
  /** An event's sticker. */
  eventSticker: "#DCEBF7",
  /** The edge of an event's sticker. */
  eventEdge: "#8FB3D1",
  /** A task's sticker. */
  taskSticker: "#FFF6C9",
  /** The edge of a task's sticker. */
  taskEdge: "#D9C77A",
  /** The edge of a note's sticker, which is sticker paper. */
  noteEdge: "#B8B0A0",
  /** The sticker of something hidden from the page. */
  hiddenSticker: "#D9D6CF",
  /** The edge of a hidden sticker. */
  hiddenEdge: "#BDB8AD",
  /** The bar beside an event's sticker that shows how far it reaches through the day. */
  reach: "#4F86B8",
  /** The ring and initial on a person's marker, over their colour. */
  onMarker: "#FFFFFF",
} as const;

/** The families Foyer's text is set in: IBM Plex Sans Condensed for what Foyer prints, such as
 *  dates, labels and headings, IBM Plex Sans for what people type, Noto Color Emoji for emoji on
 *  pages, and the system's fixed-width family for codes to copy. */
export const families = {
  printed: "IBM Plex Sans Condensed",
  typed: "IBM Plex Sans",
  emoji: "Noto Color Emoji",
  code: "monospace",
} as const;

/** The weights text is set in. */
export const weights = {
  light: "300",
  regular: "400",
  medium: "500",
  semiBold: "600",
  bold: "700",
} as const;

/** How a kind of text looks: its family, weight, size in points and colour. Its line height is a
 *  multiple of its size, its letter spacing a share of its size, and capitals sets it in capitals. */
export type TextLook = {
  family: keyof typeof families;
  weight: keyof typeof weights;
  size: number;
  colour: keyof typeof colours;
  lineHeight?: number;
  letterSpacing?: number;
  capitals?: boolean;
};

/** A kind of text as a style, its line height rounded to whole points. */
export function textStyle(look: TextLook): TextStyle {
  return {
    fontFamily: families[look.family],
    fontWeight: weights[look.weight],
    fontSize: look.size,
    color: colours[look.colour],
    ...(look.lineHeight === undefined
      ? null
      : { lineHeight: Math.round(look.size * look.lineHeight) }),
    ...(look.letterSpacing === undefined
      ? null
      : { letterSpacing: look.size * look.letterSpacing }),
    ...(look.capitals ? { textTransform: "uppercase" } : null),
  };
}

/** Sizes in points: touch targets, where the phone's layout ends, each device's side margins and
 *  titles, and the sizes of the parts views are built from. */
export const sizes = {
  touchTarget: 44,
  wideFrom: 700,
  margin: { phone: 20, iPad: 26, desktop: 32 },
  title: { phone: 32, wide: 36 },
  /** The bar of views down the side of a wide window. */
  sideBar: 132,
  /** A column of lists, such as the overview's. */
  column: 560,
  /** A panel laid over a view, such as the spaces or Stick on this page. */
  panel: 320,
  /** A question asked over a view. */
  dialog: 420,
  /** A box to tick. */
  checkbox: 16,
  /** The room a sticker keeps at its left for its box. */
  stickerCheckbox: 32,
  /** The width of the bar that shows an event's reach. */
  reach: 4,
  /** An ink's swatch. */
  swatch: 22,
  /** A person's marker. */
  marker: 24,
  /** A day's number on a calendar page, and the round mark on today's. */
  dayNumber: 30,
  /** The handle that widens text being edited. */
  handle: 16,
} as const;

/** How each kind of text looks, by what it is. */
export const textLooks = {
  /** A view's title, at its size for the layout. */
  title: {
    family: "printed",
    weight: "medium",
    size: sizes.title.wide,
    colour: "strong",
    lineHeight: 1.1,
  },
  /** The heading of a panel or a list. */
  heading: { family: "printed", weight: "semiBold", size: 15, colour: "strong" },
  /** A heading within a panel or a form. */
  subheading: { family: "printed", weight: "semiBold", size: 14, colour: "strong" },
  /** Questions, messages, and the names of choices and tools. */
  body: { family: "printed", weight: "regular", size: 15, colour: "strong" },
  /** The second lines of items, hints and small print. */
  line: { family: "printed", weight: "regular", size: 12, colour: "label" },
  /** What Foyer refused or couldn't do. */
  problem: { family: "printed", weight: "regular", size: 12, colour: "refused" },
  /** The title of an item in a list. */
  itemTitle: { family: "typed", weight: "regular", size: 15, colour: "dark" },
  /** The title of an item opened on its own. */
  openedTitle: { family: "typed", weight: "regular", size: 17, colour: "dark" },
  /** What people type in a field. */
  field: { family: "typed", weight: "regular", size: 14, colour: "black" },
  /** A sticker's title. */
  stickerTitle: { family: "typed", weight: "regular", size: 13, colour: "dark" },
  /** The line under a sticker's title. */
  stickerLine: { family: "printed", weight: "light", size: 11, colour: "label" },
  /** The tick in a ticked box. */
  tick: { family: "printed", weight: "semiBold", size: 11, colour: "sticker", lineHeight: 1.2 },
  /** The names of the days over a week's columns. */
  weekday: {
    family: "printed",
    weight: "semiBold",
    size: 15,
    colour: "label",
    letterSpacing: 0.12,
    capitals: true,
  },
  /** The hours beside a day's times. */
  hour: { family: "printed", weight: "regular", size: 11, colour: "faint" },
  /** A day's number on a calendar page. */
  dayNumber: { family: "printed", weight: "medium", size: 22, colour: "strong" },
  /** Codes and addresses to copy. */
  code: { family: "code", weight: "regular", size: 12, colour: "black" },
  /** A person's initial on their marker. */
  initial: { family: "typed", weight: "bold", size: 13, colour: "onMarker" },
} as const satisfies Record<string, TextLook>;

/** The spaces between and around things, in points, smallest first. */
export const spacing = {
  tiny: 2,
  smaller: 4,
  small: 6,
  medium: 8,
  large: 12,
  larger: 16,
  largest: 24,
} as const;

/** How round corners are, in points: a page's, and those of stickers, sheets and controls. */
export const radii = {
  page: 2,
  corner: 3,
} as const;

/** How wide lines are, in points: borders, the rules printed on pages and the edges of boxes and
 *  markers, the ring around the chosen ink, and the dashed line under text cut off by the page. */
export const lines = {
  border: 1,
  rule: 1.5,
  chosen: 2,
  cut: 3,
  /** The cut line's dashes and the gaps between them. */
  cutDashes: [6, 4],
} as const;

/** How typed text is laid out on pages, in the page's own points: its colour, how far apart its
 *  blocks are, how far each level of a list is indented, and the column a list's markers take. */
export const pageText = {
  colour: colours.black,
  lineHeight: 1.35,
  blockGap: 4,
  indentStep: 18,
  markerWidth: 16,
} as const;

/** How each kind of block on a page looks: its size in points, whether it's bold, and the space
 *  above it when another block comes before it. */
export const blockLooks: Record<TextBlockKind, { size: number; bold: boolean; above: number }> = {
  paragraph: { size: 12, bold: false, above: 0 },
  heading1: { size: 22, bold: true, above: 10 },
  heading2: { size: 17, bold: true, above: 8 },
  heading3: { size: 14, bold: true, above: 6 },
  bulleted: { size: 12, bold: false, above: 0 },
  numbered: { size: 12, bold: false, above: 0 },
};

/** One drop shadow, in points, with its blur as CSS measures it. */
export type Shadow = { x: number; y: number; blur: number; colour: string };

/** The three heights something sits at: printed on the paper, stuck to it, and lifted while it's
 *  held, which also turns it and raises it. A page lies on the surface with shadows of its own. */
export const depth = {
  printed: [] as readonly Shadow[],
  stuck: [
    { x: 0, y: 0.5, blur: 0, colour: "rgba(60, 48, 30, 0.22)" },
    { x: 0, y: 2, blur: 5, colour: "rgba(60, 48, 30, 0.14)" },
  ] as readonly Shadow[],
  lifted: [
    { x: 0, y: 14, blur: 28, colour: "rgba(60, 48, 30, 0.22)" },
    { x: 0, y: 4, blur: 8, colour: "rgba(60, 48, 30, 0.14)" },
  ] as readonly Shadow[],
  page: [
    { x: 0, y: 1, blur: 2, colour: "rgba(60, 48, 30, 0.14)" },
    { x: 0, y: 8, blur: 22, colour: "rgba(60, 48, 30, 0.1)" },
  ] as readonly Shadow[],
} as const;

/** How something lifted is held: raised, turned and a little larger. */
export const liftedHold = { raise: 8, turn: -3, scale: 1.04 } as const;

/** Shadows as a CSS `box-shadow`, which React Native takes on the iPad and the web. */
export function boxShadow(shadows: readonly Shadow[]): string {
  if (shadows.length === 0) return "none";
  return shadows.map(({ x, y, blur, colour }) => `${x}px ${y}px ${blur}px ${colour}`).join(", ");
}

/** The device a view is laid out for: a phone below `sizes.wideFrom` points wide; otherwise the
 *  iPad in the iPad app, and a desktop on the web. */
export type Device = "phone" | "iPad" | "desktop";

/** How a view is laid out in a window `width` points wide, in the iPad app or on the web. */
export type Layout = { device: Device; wide: boolean; margin: number; titleSize: number };

/** The layout for a window `width` points wide, in the iPad app or on the web. */
export function layoutFor(width: number, app: "iPad" | "web"): Layout {
  const wide = width >= sizes.wideFrom;
  const device: Device = !wide ? "phone" : app === "iPad" ? "iPad" : "desktop";
  return {
    device,
    wide,
    margin: sizes.margin[device],
    titleSize: wide ? sizes.title.wide : sizes.title.phone,
  };
}
