import type { SpaceColour, TextBlockKind } from "@foyer/shared";
import type { TextStyle } from "react-native";

/** The colours Foyer is drawn in: its paper, what it prints, and what people write. */
export const colours = {
  /** The surface behind pages and lists. */
  surface: "#ECE6DA",
  /** A page's paper. */
  page: "#FBF8F1",
  /** Stickers, and the sheets laid over a view. */
  sticker: "#FFFDF8",
  /** Paper in shade: the days of other months on a month's page, and hidden stickers. */
  shade: "#F4F0E8",
  /** Rules and lines Foyer prints, and the edges of stickers. */
  rule: "#DDD5C7",
  /** The outline of a button that isn't filled. */
  outline: "#B9B1A3",
  /** Faint marks, such as an unticked box or a task that's done. */
  faint: "#8C8477",
  /** Labels, details and the second lines of items. */
  label: "#6E675C",
  /** Titles, headings, messages and anything else Foyer prints to stand out. */
  strong: "#3D3830",
  /** The Pencil's black: what people write and type, and the buttons that stand out. */
  black: "#1F1D1A",
  /** The Pencil's blue, which also shows how far an event reaches through its day. */
  blue: "#2255AA",
  /** The Pencil's red, which also marks today, now, and what Foyer couldn't do. */
  red: "#B0302A",
  /** The dimming behind a question that waits for an answer. */
  dimmed: "rgba(43, 40, 35, 0.3)",
} as const;

/** The colours members take, one each, in the order they joined the household, a seventh member
 *  starting again from the first. A member's colour fills their marker and chip, with their
 *  initial in the Pencil's black, which reads on each of them. */
export const memberColours = [
  "#D6702C",
  "#4A90C8",
  "#5A9A44",
  "#A97BC0",
  "#AD8410",
  "#D6677A",
] as const;

/** The colours spaces take, by the names they're stored under: muted, like notebook covers, apart
 *  from each other and from the members' colours. A space's colour is a small tab beside its name,
 *  where members are round. */
export const spaceColours: Readonly<Record<SpaceColour, string>> = {
  terracotta: "#C46A3F",
  sage: "#6F9461",
  berry: "#A8434A",
  slate: "#5B6E88",
  ochre: "#C9A25E",
  plum: "#7A4769",
  teal: "#2F7A78",
  moss: "#696A2A",
};

/** The tab of the Inbox, which has no colour, and of a space whose colour the app doesn't know. */
export const neutralSpaceColour = "#A39B8E";

/** The families Foyer's text is set in: IBM Plex Sans Condensed for what Foyer prints, such as
 *  dates, labels and headings, and IBM Plex Sans for what people type. */
export const families = {
  printed: "IBM Plex Sans Condensed",
  typed: "IBM Plex Sans",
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
 *  titles, the controls beside a title, small marks, the capture button and buttons' pictures,
 *  and the widths of panels and columns. */
export const sizes = {
  touchTarget: 44,
  wideFrom: 700,
  margin: { phone: 20, iPad: 26, desktop: 32 },
  title: { phone: 32, wide: 36 },
  /** How far below the top of a view's title the chevron beside it sits, at each title's size. */
  handleDrop: { phone: 7, wide: 8 },
  /** The height of a small pencil button among a view's arrows, such as Today, which still takes
   *  a touch target's height to tap. */
  smallButton: 34,
  /** An arrow's width on a phone when the Calendar's switch shares the row. */
  tightArrow: 36,
  /** The Calendar's switch: each choice's width on a phone and on a wide screen, its height, and
   *  the space between the choices and the switch's outline. */
  switch: { choice: { phone: 32, wide: 36 }, height: 30, inset: 3 },
  /** Small things drawn in views: a box to tick or a handle, a swatch, and the round mark on
   *  today's number or the room a sticker keeps for its box. */
  mark: { small: 16, medium: 24, large: 32 },
  /** A person, as a mark in their colour with their initial: their marker on a page, pointing or
   *  waiting to, and their chip wherever they're named. Each has its width and its initial's size. */
  person: {
    pointing: { width: 30, initial: 13 },
    waiting: { width: 28, initial: 13 },
    chip: { width: 22, initial: 10 },
    /** Their chip beside a view's title, among the chips of whoever sees a space, each laid over
     *  the one before by `overlap`. */
    titleChip: { width: 26, initial: 12, overlap: 7 },
  },
  /** A space's tab beside its name: its width and height, and the space between it and the name. */
  spaceTab: { width: 7, height: 10, gap: 6 },
  /** The capture button's width, on a phone and on a wide screen. */
  capture: { phone: 52, wide: 60 },
  /** How long the strokes of a button's picture are, on a round button and the capture button,
   *  and the boxes other pictures are drawn in: small beside a view's title and in the Calendar's
   *  switch, large on arrows and menus. */
  icon: { round: 12, capture: 18, small: 20, large: 22 },
  /** A panel or a question laid over a view. */
  panel: 320,
  /** A column of lists, such as the overview's. */
  column: 560,
} as const;

/** How each kind of text looks, by what it is. Printed text is what Foyer says; typed text is
 *  what people wrote. */
export const textLooks = {
  /** A view's title, at its size for the layout. */
  title: {
    family: "printed",
    weight: "medium",
    size: sizes.title.wide,
    colour: "strong",
    lineHeight: 1.1,
  },
  /** Under a view's title: another day's date, a week's days, or who sees a space. */
  subtitle: {
    family: "printed",
    weight: "light",
    size: 14,
    colour: "label",
    lineHeight: 1.3,
  },
  /** The heading of a section or a panel, and a day's number on a calendar page. */
  heading: { family: "printed", weight: "medium", size: 16, colour: "strong" },
  /** What people wrote, at full size: an item's title, and what they type in a field. */
  entry: { family: "typed", weight: "regular", size: 16, colour: "black" },
  /** Questions, messages, and the names of choices and tools. */
  message: { family: "printed", weight: "regular", size: 14, colour: "strong" },
  /** What people wrote, set small: a sticker's title. */
  note: { family: "typed", weight: "regular", size: 14, colour: "black" },
  /** A person's initial, on their marker, and smaller on their chip. */
  initial: {
    family: "typed",
    weight: "semiBold",
    size: sizes.person.pointing.initial,
    colour: "black",
  },
  /** Details: an item's second line, dates, hours, hints and problems. */
  detail: { family: "printed", weight: "light", size: 12.5, colour: "label" },
  /** Labels over sections and the names of the days, in capitals. */
  label: {
    family: "printed",
    weight: "semiBold",
    size: 12,
    colour: "label",
    letterSpacing: 0.12,
    capitals: true,
  },
} as const satisfies Record<string, TextLook>;

/** The spaces between and around things, in points, on a grid of 4, smallest first. */
export const spacing = {
  extraSmall: 4,
  small: 8,
  medium: 12,
  large: 16,
  extraLarge: 24,
} as const;

/** How round corners are, in points: a page's; those of stickers, sheets and controls; round, for
 *  pills, swatches and markers; and a space's tab's, rounder at its edge than at its spine. */
export const radii = {
  page: 2,
  sticker: 3,
  round: 999,
  tabSpine: 1.5,
  tabEdge: 2.5,
} as const;

/** How wide lines are, in points: hairline borders, and the strokes of the rules printed on pages,
 *  of fields and boxes, and of the rings around markers and the chosen ink. */
export const lines = {
  hairline: 1,
  stroke: 1.5,
} as const;

/** How typed text is laid out on pages, in the page's own points: its colour, how far apart its
 *  blocks are, how far each level of a list is indented, and the column a list's markers take. */
export const pageText = {
  colour: colours.black,
  lineHeight: 1.35,
  blockGap: 4,
  indentStep: 18,
  markerWidth: 16,
  /** The family emoji are drawn in on pages. */
  emojiFamily: "Noto Color Emoji",
  /** The dashed line under text the page cuts off: its width, and its dashes and gaps. */
  cut: { width: 3, dashes: [6, 4] },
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

/** One shadow, in points, with its blur as CSS measures it: dropped behind, or inset within. */
export type Shadow = { x: number; y: number; blur: number; colour: string; inset?: boolean };

/** The three heights something sits at: printed on the paper, stuck to it, and lifted while it's
 *  held, which also turns it and raises it. A page lies on the surface with shadows of its own, a
 *  person's marker hovers where they point, and a filled button pressed in sinks into the paper. */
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
  pointing: [{ x: 0, y: 3, blur: 8, colour: "rgba(60, 48, 30, 0.22)" }] as readonly Shadow[],
  pressed: [
    { x: 0, y: 2, blur: 4, colour: "rgba(0, 0, 0, 0.45)", inset: true },
  ] as readonly Shadow[],
} as const;

/** How something lifted is held: raised, turned and a little larger. */
export const liftedHold = { raise: 8, turn: -3, scale: 1.04 } as const;

/** How far a button sinks while it's pressed. */
export const pressedSink = 1;

/** Shadows as a CSS `box-shadow`, which React Native takes on the iPad and the web. */
export function boxShadow(shadows: readonly Shadow[]): string {
  if (shadows.length === 0) return "none";
  return shadows
    .map(
      ({ x, y, blur, colour, inset }) =>
        `${inset ? "inset " : ""}${x}px ${y}px ${blur}px ${colour}`,
    )
    .join(", ");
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
