import {
  type BudgetKindName,
  imageSticker,
  noteHeadRoom,
  type SpaceColour,
  type TextBlockKind,
} from "@foyer/shared";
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
  /** Fainter rules printed to write along, such as the hours across a day. */
  guide: "#ECE5D8",
  /** The lines and grid printed on a notebook page, a shade darker than a day's guides. */
  notebookGuide: "#E3DCCF",
  /** The dots printed on a dotted notebook page, darker than a rule, since they're small. */
  dot: "#CFC6B6",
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
  /** The binding across the top of a pad and of a wall calendar. */
  binding: "#4A443B",
  /** The shade along the edge where a notebook's pages are bound. */
  fold: "rgba(60, 48, 30, 0.16)",
  /** The Pencil's blue, which also shows how far an event reaches through its day. */
  blue: "#2255AA",
  /** Pencil shading on the paper, and the outline around it, such as over an event of one of the
   *  member's other calendars: time already taken, to plan around. */
  shading: "rgba(110, 103, 92, 0.4)",
  /** The same shading faded to nothing, where its strokes fade out, such as near words. */
  shadingFaded: "rgba(110, 103, 92, 0)",
  /** The Pencil's red, which also marks today, now, and what Foyer couldn't do. */
  red: "#B0302A",
  /** The line under handwriting in a field that couldn't be read, the Pencil's red half seen. */
  notRead: "rgba(176, 48, 42, 0.5)",
  /** The faint red of a margin line, such as the one down a day page's left column, or under a
   *  sheet's heading, as on an index card. */
  margin: "rgba(176, 48, 42, 0.35)",
  /** The dimming behind a question that waits for an answer, and behind an item opened in front of
   *  a view. */
  dimmed: "rgba(43, 40, 35, 0.3)",
  /** The lighter dimming of a view on a phone while a row is carried over the tray of spaces. */
  underTray: "rgba(60, 48, 30, 0.16)",
  /** The lighter dimming over an item opened as a layer with another opened on top of it. */
  dimmedUnder: "rgba(31, 29, 26, 0.16)",
  /** The thin strip a page's bar folds into once the page is edge to edge: its paper, letting a
   *  little of the page under it through. */
  strip: "rgba(251, 248, 241, 0.92)",
  /** Typed lines picked whole, washed in the Pencil's blue as selected words are. */
  picked: "rgba(34, 85, 170, 0.12)",
  /** The fine edge just inside a photo, where it meets the paper around it. */
  photoEdge: "rgba(60, 48, 30, 0.1)",
  /** The desk drawn over everything behind a picture opened large, letting a little through. */
  deskOver: "rgba(236, 230, 218, 0.9)",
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

/** A colour written `#RRGGBB`, darkened by laying `share` of black over it. */
export function shaded(colour: string, share: number): string {
  const channel = (at: number) =>
    Math.round(Number.parseInt(colour.slice(at, at + 2), 16) * (1 - share))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(1)}${channel(3)}${channel(5)}`.toUpperCase();
}

/** A colour written `#RRGGBB`, seen through: `share` of it laid over what's under it. */
export function seeThrough(colour: string, share: number): string {
  const channel = (at: number) => Number.parseInt(colour.slice(at, at + 2), 16);
  return `rgba(${channel(1)}, ${channel(3)}, ${channel(5)}, ${share})`;
}

/** The colour of each kind of budget item, shading it in pencil wherever it's drawn: Income in
 *  sage, Expenses in terracotta, Debt in berry, Subscriptions in teal and Budgets in slate, as the
 *  spaces' colours are. */
export const budgetKindColours: Readonly<Record<BudgetKindName, string>> = {
  income: spaceColours.sage,
  expense: spaceColours.terracotta,
  debt: spaceColours.berry,
  subscription: spaceColours.teal,
  budget: spaceColours.slate,
};

/** The families Foyer's text is set in: IBM Plex Sans Condensed for what Foyer prints, such as
 *  dates, labels and headings, and IBM Plex Sans for what people type and the words on buttons. */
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
 *  the message that offers Undo, and the widths of panels and columns. */
export const sizes = {
  touchTarget: 44,
  wideFrom: 700,
  margin: { phone: 20, iPad: 26, desktop: 32 },
  title: { phone: 24, wide: 36 },
  /** The height of a small pencil button among a view's arrows, such as Today, which still takes
   *  a touch target's height to tap. */
  smallButton: 34,
  /** The Calendar's switch on a wide screen: each choice's width, its height, and the space
   *  between the choices and the switch's outline. */
  switch: { choice: 36, height: 30, inset: 3 },
  /** A switch that turns a setting on or off, such as a space's Show done tasks in its menu: its
   *  width and height, and the round knob that slides along it. */
  toggle: { width: 40, height: 24, knob: 18 },
  /** Small things drawn in views: a box to tick or a handle, a swatch, and the round mark on
   *  today's number or the room a sticker keeps for its box. */
  mark: { small: 16, medium: 24, large: 32 },
  /** A pen's palette at the foot of a page on the web: each ink's swatch, the paper between the
   *  chosen ink and the ring around it, and the rule between the inks and the tools. */
  inkPalette: { swatch: 18, ringGap: 2, divider: 22 },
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
  /** The red mark at the top right of a member's chip while something of theirs needs them, such as
   *  Google Calendar to reconnect. */
  chipMark: 8,
  /** A sticker on a page, in the page's points: with a second line, as on most pages, or one line
   *  tall, as on calendar pages. Each has its round tick, centred in a task's round end, the room
   *  its words keep from its ends, and how deep the notches in an event's sides are. */
  sticker: {
    twoLines: { tick: 26, end: 16, notch: 5 },
    oneLine: { tick: 20, end: 12, notch: 4 },
    /** A note's slip, turned `turn` degrees: its first page in small, `inset` in and `page` tall,
     *  its title `gap` under it, and that page's ink drawn `ink` points wider so it still shows. */
    slip: { inset: 5, page: 60, gap: 4, turn: -2, ink: 0.5 },
    /** A picture's sticker, turned `turn` degrees, with `imageSticker`'s sizes. While it waits
     *  to be sent, its photo shows `waiting` of itself, and its words follow a dashed `ring` by
     *  `ringGap`. */
    picture: { ...imageSticker, turn: -1.5, waiting: 0.92, ring: 8, ringGap: 4 },
  },
  /** A picture opened large, on a phone and on a wider screen: the paper `mat` around it, and its
   *  caption `gap` under it, with the line saying where it's stuck `captionGap` under that. */
  openedPicture: { mat: { phone: 6, wide: 10.6 }, gap: 12, captionGap: 2 },
  /** A space's tab beside its name: its width and height, and the space between it and the name. */
  spaceTab: { width: 7, height: 10, gap: 6 },
  /** A row in a list: its round tick's width, and how far each level of items under an item is
   *  indented. */
  row: { tick: 22, indent: 28 },
  /** The tools for typing lines, in screen points: the lifted menus, the handle in a line's margin
   *  `gap` before it, the strip over selected words with square buttons, and the strip over a touch
   *  keyboard, its buttons at least `button` wide and `press` tall. */
  typing: {
    /** A lifted menu, `wide` where a choice in it shows its keys, such as ⌘ Return. */
    menu: { width: 220, wide: 300, row: 36, mark: 24 },
    handle: { add: 24, grip: 22, height: 28, gap: 8 },
    words: { height: 40, button: 32 },
    strip: { height: 48, button: 40, press: 38, rule: 22 },
  },
  /** The capture button's width, on a phone and on a wide screen. */
  capture: { phone: 56, wide: 60 },
  /** The capture's sheet: the kind at its line's start, `overhang` points into the sheet's margin,
   *  with a chevron; the round send button; the chips under the line; and the menu of kinds, turned
   *  `turn` degrees as it's lifted, with a tick beside the one chosen. */
  captureSheet: {
    kind: { width: 34, height: 40, overhang: 6, chevron: 12 },
    /** A budget item's kind, a square of its shading where the kind's picture is. */
    swatch: 18,
    /** The box a budget item's amount is typed in, at the line's end: at least `least` wide. */
    amount: { least: 64, height: 34 },
    send: 40,
    chip: 30,
    menu: { width: 180, tick: 14, turn: -1 },
    /** A task sent off the line as a sticker, `height` tall, its round tick in its round end and
     *  its words `end` in from its other end, shrinking to `shrunk` of its size into the space
     *  chip, which dips `dip` points as it takes it, its count growing by `grow`. */
    sent: { height: 40, end: 16, shrunk: 0.45, dip: 2, grow: 1.12 },
  },
  /** The month and year the capture's when opens: its chevron, rows of weekdays, days and the
   *  Repeat list, dots, a month's square, the rings drawn around today and this month, and the
   *  share of their first distance two fingers pinch in to, to go out to the year. */
  whenPicker: {
    chevron: 12,
    weekdays: 16,
    day: 36,
    ring: 30,
    dot: 3.5,
    dotGap: 2,
    month: 52,
    monthGap: 10,
    monthRing: { width: 64, height: 40 },
    row: 40,
    pinch: 0.75,
  },
  /** Where the capture button sits in the corner of a view, in from its right edge and up from its
   *  foot, on each device. */
  captureCorner: {
    phone: { right: 20, bottom: 46 },
    iPad: { right: 24, bottom: 24 },
    desktop: { right: 32, bottom: 32 },
  },
  /** How long the strokes of a button's picture are, on a round button and the capture button,
   *  and the boxes other pictures are drawn in: before a button's words, small beside a view's
   *  title and in the Calendar's switch, large on arrows and menus. */
  icon: { round: 12, capture: 18, button: 18, small: 20, large: 22 },
  /** A panel or a question laid over a view. */
  panel: 320,
  /** A sheet's widest on a wide screen: the capture's, and a question's or a search's. On a phone,
   *  a sheet takes the width, `spacing.small` in from each side. */
  sheet: { capture: 420, question: 340 },
  /** The message that offers Undo at the foot of a view: its widest, and its height with a line. */
  message: { width: 360, height: 52 },
  /** How wide a row carried over the tray of spaces is, at most. */
  carried: 210,
  /** A column of lists, such as Today's. */
  column: 560,
  /** A page beside a list on a wide screen: the list's widest on the iPad and on a desktop, and
   *  the space between the list and the page. */
  besideList: { list: { iPad: 500, desktop: 580 }, gap: { iPad: 40, desktop: 56 } },
  /** The Budget's view on a wide screen: its list's widest, the room kept beside it for the
   *  breakdown, and the space between them, on the iPad and on a desktop. */
  budget: {
    list: { iPad: 500, desktop: 560 },
    breakdown: { iPad: 500, desktop: 620 },
    gap: { iPad: 48, desktop: 72 },
  },
  /** The edge of the next page that peeks in at the right of a page with the whole width, on the
   *  iPad and on a desktop, or of a notebook's page on a phone, the shade along it, and the round
   *  button in it that turns to it on a wide screen. */
  nextPage: {
    edge: { phone: 18, iPad: 80, desktop: 96 },
    shade: 48,
    button: 40,
    /** The edge of a notebook's back cover, which lies in the next page's place after its last. */
    cover: { phone: 12, iPad: 50, desktop: 60 },
    /** The shade along the back cover where it's bound. */
    coverShade: 14,
  },
  /** The paper button just inside a page's top outer corner, `corner` in, which a pointer within
   *  `reach` brings; and the papers sliding out to its left, each `choice` wide, `gap` apart and
   *  `inset` in from their outline. */
  paperCorner: { button: 36, corner: 10, reach: 80, choice: 36, gap: 2, inset: 4 },
  /** The thin strip across the top of a page edge to edge, which its bar folds into, and how far
   *  in from the screen's left or right edge a swipe that turns the page starts, where only such a
   *  swipe turns it. */
  strip: 28,
  edgeSwipe: 24,
  /** The small map of a page in its strip, once the page is larger than the screen: how tall it
   *  is, as wide as the page's shape makes it, and its mark of what shows at least `mark` across. */
  pageMap: { height: 20, mark: 3 },
  /** What a view prints around a calendar page: the hours beside a day, in a column `width` wide,
   *  `gap` before the page, when they're at least `apart` on the screen; the weekdays over a month,
   *  `above` it and `inset` into each day; and the dot that starts the line of now. */
  aroundPage: {
    hours: { width: 40, gap: 4, apart: 14 },
    weekdays: { above: 22, inset: 4 },
    now: 8,
  },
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
  /** Where a page is, beside its bar's name or a view's title, such as a day's date. */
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
  /** What people write in the capture's line, larger than an entry so nothing competes with it. */
  capture: { family: "typed", weight: "regular", size: 18, colour: "black" },
  /** An amount typed in the capture's box at the end of its line. */
  amount: { family: "typed", weight: "regular", size: 17, colour: "black" },
  /** Questions, messages, and the names of choices and tools. */
  message: { family: "printed", weight: "regular", size: 14, colour: "strong" },
  /** The words on a button, set as what people type. */
  button: { family: "typed", weight: "medium", size: 15, colour: "strong" },
  /** The words on a small button, such as Today among a view's arrows, and on a tab. */
  smallButton: { family: "typed", weight: "regular", size: 14, colour: "strong" },
  /** What people wrote, set small: a sticker's title. */
  note: { family: "typed", weight: "regular", size: 14, colour: "black" },
  /** What people wrote, set smallest: a note's title on its sticker, under its first page. */
  slip: { family: "typed", weight: "regular", size: 9, colour: "black", lineHeight: 1.25 },
  /** A person's initial, on their marker, and smaller on their chip. */
  initial: {
    family: "typed",
    weight: "semiBold",
    size: sizes.person.pointing.initial,
    colour: "black",
  },
  /** Details: an item's second line, dates, hours, hints and problems. */
  detail: { family: "printed", weight: "light", size: 12.5, colour: "label" },
  /** A word marking an item, such as Now or Next on the event Today shows. */
  tag: { family: "printed", weight: "semiBold", size: 12, colour: "strong" },
  /** Labels over sections and the names of the days, in capitals. */
  label: {
    family: "printed",
    weight: "semiBold",
    size: 12,
    colour: "label",
    letterSpacing: 0.12,
    capitals: true,
  },
  /** The hours a view prints beside a calendar's day. */
  hour: { family: "printed", weight: "regular", size: 11, colour: "faint" },
  /** The weekdays a view prints over a month's days. */
  weekday: { family: "printed", weight: "medium", size: 12, colour: "faint" },
  /** A day's number on the month a day is picked from. */
  pickerDay: { family: "typed", weight: "regular", size: 15, colour: "strong" },
  /** A month's name among the year's, where a day is picked from. */
  pickerMonth: { family: "typed", weight: "medium", size: 15, colour: "strong" },
  /** The month or year shown where a day is picked from, and what's being chosen there, such as
   *  Repeat. */
  pickerHeading: {
    family: "printed",
    weight: "semiBold",
    size: 13,
    colour: "label",
    letterSpacing: 0.1,
    capitals: true,
  },
  /** The weekdays' letters over the month a day is picked from. */
  pickerWeekday: { family: "printed", weight: "regular", size: 11, colour: "label" },
  /** The names of the papers under a page's switcher of papers. */
  paperName: { family: "printed", weight: "regular", size: 11, colour: "label" },
  /** What people wrote under a picture on its sticker. */
  caption: { family: "typed", weight: "regular", size: 11, colour: "black", lineHeight: 1.25 },
  /** What a picture's sticker says while it waits to be sent. */
  waiting: { family: "printed", weight: "regular", size: 9.5, colour: "label", lineHeight: 1.25 },
  /** A picture's caption under it, opened large, and the line saying where it's stuck. */
  openedCaption: { family: "typed", weight: "medium", size: 15, colour: "black", lineHeight: 1.25 },
  openedWhere: {
    family: "printed",
    weight: "regular",
    size: 12,
    colour: "label",
    lineHeight: 1.25,
  },
} as const satisfies Record<string, TextLook>;

/** What calendar pages print, in the page's own points, in a day's head and a month's square, and
 *  in the month's smaller squares on a phone: a larger date, and its counts beside a box for tasks
 *  and a bar for events, with the shape of its first all-day event. */
export const calendarPrint = {
  head: {
    date: { family: "printed", weight: "medium", size: 32, colour: "strong", lineHeight: 1 },
    /** Today's date, in the middle of a `box`, with a ring drawn around it by hand, `width` by
     *  `height` and `stroke` wide: on a square, wider than tall around its two digits. */
    today: { box: 44, width: 53, height: 53, stroke: 2.75 },
    weekday: { family: "printed", weight: "medium", size: 14, colour: "label" },
    count: { family: "printed", weight: "regular", size: 14, colour: "label" },
  },
  square: {
    date: { family: "printed", weight: "medium", size: 24, colour: "strong", lineHeight: 1 },
    today: { box: 34, width: 48, height: 41, stroke: 2.1 },
    count: { family: "printed", weight: "regular", size: 13, colour: "label", lineHeight: 1 },
    countGap: 14,
  },
  /** The events of the member's other calendars, shaded on the paper in pencil, inside a rounded
   *  outline at least a title tall. */
  painted: {
    /** An event's title. */
    title: { family: "typed", weight: "regular", size: 14, colour: "strong", lineHeight: 1.2 },
    /** An event's time, under its title, and the small line of a day's all-day events. */
    time: { family: "printed", weight: "light", size: 12.5, colour: "label", lineHeight: 1.2 },
    /** How far in from a block's sides its words are, and at most half that from its top. */
    padding: 6,
    /** How far in from a day's column a block stops. */
    inset: 4,
    corner: 6,
    /** How far apart the shading's strokes are, in the screen's points, to read as pencil at any
     *  size. */
    apart: 4.5,
  },
  smallSquare: {
    date: { family: "printed", weight: "medium", size: 52, colour: "strong", lineHeight: 1 },
    today: { box: 70, width: 96, height: 76, stroke: 4.5 },
    count: { family: "printed", weight: "medium", size: 35, colour: "label", lineHeight: 1 },
    countGap: 19,
    markGap: 7,
    task: { size: 26, line: 5, corner: 5 },
    event: { width: 33, height: 19, corner: 5 },
    allDay: { height: 24, corner: 5 },
  },
} as const satisfies Record<string, Record<string, TextLook | number | Record<string, number>>>;

/** What a notebook page prints under its ink, in the page's own points: its guides, `apart` from
 *  each other, stopping short of its sides and foot and leaving room for a heading at its top, and
 *  how wide a dot is. */
export const notebookPrint = {
  guides: { top: noteHeadRoom, sides: 36, bottom: 30, apart: 18 },
  dot: 1.8,
  /** The head printed on a note's first page, from the guides' side: the note's title, its top
   *  `top` points down, and the line under it, with the space's tab, as large as beside a detail
   *  in a list, then the space and the day the note was made. */
  head: {
    title: {
      top: 30,
      look: { family: "typed", weight: "semiBold", size: 24, colour: "black", lineHeight: 1.2 },
    },
    line: {
      top: 66,
      look: { family: "printed", weight: "regular", size: 12, colour: "label", lineHeight: 1.2 },
    },
  },
  /** A page open in its notebook: how deep the shade is along its right edge, where it's bound to
   *  the next, and how many edges of the pages turned before it show at its left at most, one
   *  point apart. */
  bound: { shade: { depth: 18, from: colours.fold, to: "rgba(60, 48, 30, 0)" }, edges: 7 },
} as const;

/** The spaces between and around things, in points, on a grid of 4, smallest first. */
export const spacing = {
  extraSmall: 4,
  small: 8,
  medium: 12,
  large: 16,
  extraLarge: 24,
} as const;

/** How round corners are, in points: small paper, such as a phone's notebook in its corner, as
 *  pages lie square; stickers, sheets and controls; round, for pills, swatches and markers; and a
 *  space's tab, rounder at its edge than at its spine. */
export const radii = {
  paper: 2,
  sticker: 3,
  round: 999,
  tabSpine: 1.5,
  tabEdge: 2.5,
  /** The outer corners of a notebook's back cover. */
  cover: 6,
  /** The corners of the message at the foot of a view that offers Undo. */
  message: 8,
  /** The corners of the capture's sheet, a slip of sticker paper lifted over the view. */
  capture: 6,
  /** The corners of the box a budget item's amount is typed in, in the capture. */
  amount: 6,
  /** The corners of a small menu lifted out of what opens it, such as the capture's kinds, and of
   *  what opens it while it's open. */
  menu: 8,
  /** The corners of a row held up off its list. */
  held: 6,
  /** The top corners of the tray of spaces that slides up while a row is held. */
  tray: 18,
  /** The corners of a day or a month picked on the month and year a day is picked from, and of
   *  each month's square among the year's. */
  picked: 8,
} as const;

/** How wide lines are, in points: hairline borders, and the strokes of the rules printed on pages,
 *  of fields and boxes, and of the rings around markers and the chosen ink, and the line of a
 *  field while someone writes on it or once what's written is refused. */
export const lines = {
  hairline: 1,
  stroke: 1.5,
  writing: 2,
} as const;

/** Words Foyer writes by hand, such as a note under Today's list once its last task is ticked: how
 *  tall its small letters are, how wide its pen is, and the line it draws under the words. */
export const handwriting = { letters: 8.5, pen: lines.stroke, underline: lines.hairline } as const;

/** How typed text is laid out on pages, in the page's own points: its colour, the rows it sits on,
 *  as far apart as a notebook page's guides, and a list's markers and indents, a square each. */
export const pageText = {
  colour: colours.black,
  row: notebookPrint.guides.apart,
  /** How far each line's baseline sits above its row's guide, as a share of its size. */
  lift: 0.045,
  /** How far the typed face reaches above and below its baseline, as shares of its size. */
  face: { ascent: 1.025, descent: 0.275 },
  indentStep: notebookPrint.guides.apart,
  markerWidth: notebookPrint.guides.apart,
  /** The family emoji are drawn in on pages. */
  emojiFamily: "Noto Color Emoji",
  /** The dashed line under text the page cuts off: its width, and its dashes and gaps. */
  cut: { width: 3, dashes: [6, 4] },
} as const;

/** How each kind of block on a page looks: its size in points, whether it's bold, and how many of
 *  the page's rows each of its lines takes. Blocks have no space between them of their own. */
export const blockLooks: Record<TextBlockKind, { size: number; bold: boolean; rows: number }> = {
  paragraph: { size: 12, bold: false, rows: 1 },
  heading1: { size: 22, bold: true, rows: 2 },
  heading2: { size: 17, bold: true, rows: 2 },
  heading3: { size: 14, bold: true, rows: 1 },
  bulleted: { size: 12, bold: false, rows: 1 },
  numbered: { size: 12, bold: false, rows: 1 },
};

/** How each kind of line in a space's list looks, with the space above and below it: text a little
 *  lighter and roomier than a task, three sizes of heading, a list item as text, and the title of a
 *  task, a note or an event as `item`. */
export const listLooks: Record<
  TextBlockKind | "item",
  { look: TextLook; above: number; below: number }
> = {
  paragraph: {
    look: { family: "typed", weight: "regular", size: 15, colour: "strong", lineHeight: 1.5 },
    above: 6,
    below: 8,
  },
  heading1: {
    look: { family: "printed", weight: "medium", size: 20, colour: "strong", lineHeight: 1.2 },
    above: 20,
    below: 2,
  },
  heading2: {
    look: { family: "typed", weight: "semiBold", size: 15.5, colour: "black", lineHeight: 1.3 },
    above: 14,
    below: 1,
  },
  heading3: {
    look: {
      family: "printed",
      weight: "semiBold",
      size: 12,
      colour: "label",
      lineHeight: 1.3,
      letterSpacing: 0.08,
      capitals: true,
    },
    above: 12,
    below: 1,
  },
  bulleted: {
    look: { family: "typed", weight: "regular", size: 15, colour: "strong", lineHeight: 1.5 },
    above: 2,
    below: 2,
  },
  numbered: {
    look: { family: "typed", weight: "regular", size: 15, colour: "strong", lineHeight: 1.5 },
    above: 2,
    below: 2,
  },
  item: {
    look: { family: "typed", weight: "regular", size: 15.5, colour: "black", lineHeight: 1.3 },
    above: 7,
    below: 7,
  },
};

/** A space's list: how far a line steps in, which is as wide as the column before a title, a
 *  task's ring, the thread down from a parent's ring, the ring counting its subtasks done, and the
 *  line that offers a new task with the room its + takes. */
export const listText = {
  step: sizes.row.tick + spacing.medium,
  ring: sizes.row.tick,
  thread: { width: lines.hairline, colour: colours.rule },
  subtasks: { ring: 11, gap: spacing.extraSmall, done: colours.faint, track: colours.rule },
  /** The round button beside a task's title that opens it: how far it sits from the title, the
   *  lines in it and their ink, and its rim. */
  open: {
    size: sizes.mark.medium,
    gap: 6,
    lines: sizes.icon.round,
    ink: colours.faint,
    rim: { width: lines.hairline, colour: colours.dot },
  },
  newTask: {
    look: { family: "typed", weight: "regular", size: 14.5, colour: "outline" } as TextLook,
    above: 6,
    below: 6,
  },
  /** The foot of a list hiding its done tasks, saying how many it hides, with Show underlined. */
  hidden: {
    look: { family: "printed", weight: "regular", size: 13, colour: "label" } as TextLook,
    above: 10,
    below: 4,
  },
} as const;

/** The Budget space's list: each kind's heading, a square of its pencil shading before its name and
 *  its sum after it, over a rule; and each item's row, its monthly amount `amountGap` after its
 *  name, over a fainter rule, as the household's own headings are. */
export const budgetText = {
  kind: {
    name: { family: "printed", weight: "medium", size: 20, colour: "strong", lineHeight: 1.2 },
    sum: { family: "printed", weight: "regular", size: 14, colour: "label", lineHeight: 1.2 },
    swatch: 16,
    corner: 3,
    apart: 4,
    shading: 0.55,
    outline: 0.75,
    /** The square of what a draft takes out: fainter, and outlined in dashes. */
    out: { shading: 0.12, outline: 0.32 },
    gap: 10,
    above: 26,
    first: 8,
    below: 6,
    rule: colours.outline,
  },
  item: { above: 10, below: 10 },
  heading: { above: 14, below: 4 },
  rule: colours.rule,
  amountGap: 12,
  /** A kind with nothing in it. */
  nothing: {
    look: { family: "typed", weight: "regular", size: 15.5, colour: "faint", lineHeight: 1.3 },
    above: 10,
    below: 10,
  },
  /** A budget item's document: each section `above` the one before, its `name` over a rule `below`
   *  it, then lines at least `row` tall, each a `label` `gap` before its typed `value` or what's
   *  `worked` out, with a `chevron` after a line changed by tapping it. */
  document: {
    above: 26,
    name: {
      family: "printed",
      weight: "semiBold",
      size: 12,
      colour: "label",
      lineHeight: 1.3,
      letterSpacing: 0.08,
      capitals: true,
    },
    nameRow: 24,
    below: 4,
    row: 42,
    gap: 12,
    label: {
      width: 108,
      look: { family: "printed", weight: "regular", size: 14.5, colour: "label", lineHeight: 1.3 },
    },
    value: { family: "typed", weight: "regular", size: 15.5, colour: "black", lineHeight: 1.3 },
    worked: { family: "typed", weight: "regular", size: 15.5, colour: "strong", lineHeight: 1.3 },
    unset: { family: "typed", weight: "regular", size: 15.5, colour: "faint", lineHeight: 1.3 },
    chevron: 12,
    /** The card lifted out of Set from a statement, as wide as the document allows on a phone. */
    statement: {
      width: 420,
      title: { family: "typed", weight: "semiBold", size: 15, colour: "strong" },
    },
  },
  /** The monthly breakdown: its parts `apart`, `above` the list on a phone and `below` the view's
   *  title on a wide screen; its lines, under the strip on a wide screen; and the row that names an
   *  opened kind, its back mark `before` its start, which lines the mark's chevron up with it. */
  breakdown: {
    apart: 8,
    above: 10,
    below: 16,
    /** The strip: as tall as `height` says by screen and step, its cuts `gap` apart and at least
     *  `least` wide, shaded `apart`, `strong` and `light` in turn or `faded` over an opened kind;
     *  bare paper in a dashed outline; and an opened cut `ringed`, drawn out in dashes below it. */
    strip: {
      height: { phone: 50, wide: 64, over: 44, opened: 72 },
      gap: 3,
      least: 4,
      corner: 5,
      apart: 5,
      shading: { strong: 0.42, light: 0.3, faded: 0.2, out: 0.1 },
      outline: { strong: 0.62, light: 0.5, faded: 0.4, out: 0.3 },
      bare: colours.outline,
      ringed: { width: lines.stroke, around: 2, corner: 7 },
      drawnOut: { height: 16, dash: 3, shading: 0.55 },
      /** When more goes out than comes in: the income's `edge` across the strip, and the cuts past
       *  it ringed in dashes `around` them, in the Pencil's red, `faded` over an opened kind. */
      over: {
        colour: colours.red,
        edge: lines.writing,
        ring: lines.stroke,
        around: 3,
        corner: 7,
        faded: 0.4,
      },
    },
    lines: {
      above: 6,
      row: 38,
      gap: 10,
      name: { family: "typed", weight: "regular", size: 15, colour: "black", lineHeight: 1.3 },
      amount: { family: "typed", weight: "regular", size: 14.5, colour: "black", lineHeight: 1.3 },
      share: { family: "printed", weight: "regular", size: 13, colour: "label", lineHeight: 1.3 },
      shareWidth: 40,
      chevron: 14,
      /** A heading's items, listed under its line in its name's column: `apart` above and below
       *  each, and the last `after` the line's rule. */
      under: {
        item: { family: "typed", weight: "regular", size: 13.5, colour: "strong", lineHeight: 1.3 },
        apart: 3,
        after: 6,
      },
    },
    back: {
      row: 32,
      before: 6,
      gap: 4,
      name: { family: "printed", weight: "medium", size: 15, colour: "strong", lineHeight: 1.3 },
      said: { family: "printed", weight: "regular", size: 15, colour: "label", lineHeight: 1.3 },
    },
  },
  /** A draft laid over the plan, written in the Pencil's `ink`: what it adds or changes, the plan's
   *  figure struck through in it beside what it changes, `smaller` beside an item's amount, and the
   *  line through what it takes out, whose words fade to `out`. */
  draft: {
    ink: colours.blue,
    struck: colours.faint,
    out: colours.faint,
    smaller: 13.5,
    /** The bar over the list while a draft is open: sticker paper stuck to the surface, its pen
     *  `pen` points before its `name`, over what it changes in `said`. */
    bar: {
      above: 12,
      paddingLeft: 14,
      paddingRight: 6,
      paddingVertical: 10,
      gap: 10,
      corner: 3,
      pen: 18,
      name: { family: "typed", weight: "semiBold", size: 14.5, colour: "blue", lineHeight: 1.3 },
      said: { family: "printed", weight: "regular", size: 12.5, colour: "label", lineHeight: 1.3 },
      apart: 1,
    },
  },
} as const satisfies {
  kind: { name: TextLook; sum: TextLook; [key: string]: unknown };
  nothing: { look: TextLook; above: number; below: number };
  [key: string]: unknown;
};

/** One shadow, in points, with its blur as CSS measures it: dropped behind, or inset within, and
 *  grown or shrunk by its spread. */
export type Shadow = {
  x: number;
  y: number;
  blur: number;
  spread?: number;
  colour: string;
  inset?: boolean;
};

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
  /** The tray of spaces, risen from the foot of the view over what's under it. */
  tray: [{ x: 0, y: -10, blur: 24, colour: "rgba(60, 48, 30, 0.18)" }] as readonly Shadow[],
  /** A round button lying over a page, such as the one in the next page's edge that turns to it. */
  overPage: [
    { x: 0, y: 1, blur: 2, colour: "rgba(60, 48, 30, 0.18)" },
    { x: 0, y: 4, blur: 12, colour: "rgba(60, 48, 30, 0.14)" },
  ] as readonly Shadow[],
  /** The shade along the edge of a page where it's bound, `sizes.nextPage.shade` deep. */
  binding: [
    {
      x: sizes.nextPage.shade,
      y: 0,
      blur: sizes.nextPage.shade,
      spread: -sizes.nextPage.shade,
      colour: colours.fold,
      inset: true,
    },
  ] as readonly Shadow[],
  /** The shade along a notebook's back cover where it's bound, `sizes.nextPage.coverShade` deep. */
  cover: [
    {
      x: sizes.nextPage.coverShade,
      y: 0,
      blur: sizes.nextPage.coverShade,
      spread: -sizes.nextPage.coverShade,
      colour: "rgba(0, 0, 0, 0.22)",
      inset: true,
    },
  ] as readonly Shadow[],
  pressed: [
    { x: 0, y: 2, blur: 4, colour: "rgba(0, 0, 0, 0.45)", inset: true },
  ] as readonly Shadow[],
} as const;

/** How something lifted is held: raised, turned and a little larger. */
export const liftedHold = { raise: 8, turn: -3, scale: 1.04 } as const;

/** How a typed line lifted off the others is held, with the lines under it: raised as a sticker
 *  is, but turned and grown less, so its words stay easy to read. */
export const liftedLine = { raise: 8, turn: -1.5, scale: 1.02 } as const;

/** How a menu or a strip lifts out of where it's called, such as the / menu under the caret: from
 *  a little smaller, and `rise` points nearer to it. */
export const liftedMenu = { scale: 0.96, rise: 4 } as const;

/** A sticker carried off its page: while it's off, it shows `off` of itself, to say it peels off
 *  where it's let go, within `edge` points of the screen's edge too. Let go there, it peels away,
 *  shrinking to `scale` as it fades. */
export const peeling = { off: 0.6, edge: 24, scale: 0.85 } as const;

/** How far a view's title rises as it fades, and comes down from as it prints, when it turns
 *  into another's. */
export const titleTurn = { rise: 8 } as const;

/** The curves a move takes: `arrive`, a fast start and a long soft stop, for anything coming to
 *  rest; `leave`, a slow start and gone at speed, for anything put away or turned past; and `even`,
 *  for a dissolve. Nothing bounces. */
export type Curve = "arrive" | "leave" | "even";

/** How a move that Foyer makes on its own goes: how long it takes, in milliseconds, and its curve. */
export type Pace = { readonly duration: number; readonly curve: Curve };

/** The paces of Foyer's moves. What leaves goes quicker than what arrives. */
export const paces = {
  /** A press: a button sinking under the finger and rising again, or something lifting into the
   *  hand. */
  touch: { duration: 120, curve: "arrive" },
  /** Each stroke of a mark Foyer draws, such as a task's tick, or what it prints on a fresh page
   *  turned to, such as a notebook's head. */
  ink: { duration: 260, curve: "arrive" },
  /** The line drawn through a ticked task's title, after its tick, quicker as it's straight. */
  strike: { duration: 200, curve: "arrive" },
  /** A mark changing where it lies: a ticked task's title greying once its line is drawn, or its
   *  tick and line fading as it's unticked. */
  fade: { duration: 120, curve: "arrive" },
  /** Something small coming to rest: a sticker let go, a sheet, the tray of spaces, the Undo
   *  message. */
  settle: { duration: 260, curve: "arrive" },
  /** A whole page or view on its way: a view going out to its card or opening from it, an item's
   *  page growing, a paper laid over the list, a page turning. */
  travelIn: { duration: 320, curve: "arrive" },
  /** Anything going away: the other cards as one opens, an item's page closing, a paper put
   *  back, a sheet or the tray going down. */
  travelOut: { duration: 200, curve: "leave" },
  /** What the desk prints in place of what it printed, top to bottom, once the old has faded at
   *  Fade, such as a new place's title and list. */
  print: { duration: 200, curve: "arrive" },
  /** Moving along days, weeks and months, which is done so often that it's quicker: the shown page
   *  slides `alongOut`, then the next `alongIn`. */
  alongOut: { duration: 120, curve: "leave" },
  alongIn: { duration: 200, curve: "arrive" },
  /** A view's title turning into another's, as a paper is laid over a phone's list or put back:
   *  the old title rises and fades `titleOut`, then the new one comes down into its place
   *  `titleIn`. */
  titleOut: { duration: 120, curve: "leave" },
  titleIn: { duration: 120, curve: "arrive" },
  /** A control that shows only while someone is near it going away once they've left, such as a
   *  page's paper button: slower than it came, so that a pointer passing by doesn't flicker it. */
  fadeAway: { duration: 200, curve: "leave" },
  /** A move that only travels, with Reduce Motion on: it dissolves where it ends instead. */
  dissolve: { duration: 200, curve: "even" },
  /** A task the capture adds soon after the last, lifting and dropping straight into its place. */
  drop: { duration: 160, curve: "arrive" },
  /** Words Foyer writes by hand, such as a note under Today's list, written from their first
   *  stroke to their last, line under them included, at a hand's even speed. */
  handwriting: { duration: 600, curve: "even" },
  /** A menu or a strip put away, such as the / menu or the strip over selected words, as quickly
   *  as it lifted at `touch`. */
  putAway: { duration: 120, curve: "leave" },
  /** Something faded out once it's no longer where someone works, such as a line's handle in its
   *  margin as the caret or the pointer leaves the line. */
  fadeOut: { duration: 200, curve: "leave" },
} as const satisfies Record<string, Pace>;

/** The pace of a whole page or view arriving, `in`, or going away, `out`: a dissolve in place with
 *  Reduce Motion on. */
export function travelPace(way: "in" | "out", reduceMotion: boolean): Pace {
  if (reduceMotion) return paces.dissolve;
  return way === "in" ? paces.travelIn : paces.travelOut;
}

/** How a page that takes ink zooms past its steps, and how far two fingers take it between papers
 *  from its fitted size. */
export const pageZoom = {
  /** How many times as large as edge to edge a page zooms at most. */
  closest: 3,
  /** How soon a finger's second tap must follow its first, in milliseconds, to go edge to edge. */
  doubleTap: 300,
  /** How long after the Pencil last wrote it counts as still writing, in milliseconds. */
  writing: 1500,
  /** The share of its size a pinch takes a page to as it gathers it into the paper around it. */
  gathered: 0.5,
  /** How many times its size a spread takes a page to as it opens the paper under the fingers. */
  opened: 2,
  /** How near edge to edge a page let go of closer than it must come to rest, as a share of its
   *  width edge to edge, to settle there rather than stay. */
  settlesWithin: 0.1,
  /** Writing at the screen's edge: once the Pencil lifts within `near` of the screen's width or
   *  height of its edge, a page zoomed in glides `room` of it the other way. */
  edgeWriting: { near: 0.1, room: 1 / 3 },
} as const;

/** How paper let go of while it moves glides to a stop: its speed falls to `slowsTo` of itself
 *  each millisecond, as a scroll view slows on iOS, until it's slower than `stopsBelow` points a
 *  millisecond. */
export const glide = { slowsTo: 0.998, stopsBelow: 0.02 } as const;

/** How long a page's paper button shows on a touch screen, which has no pointer to bring it, in
 *  milliseconds: when the page opens or turns, and when a finger taps near its corner. */
export const paperButtonShows = 2000;

/** How long something is held still, in milliseconds, before it lifts into the hand. */
export const holdToLift = 400;

/** How a list scrolls by itself while something dragged in it nears the top or the foot of the
 *  part of it that shows: within `edge` points of either, faster the nearer, at up to `fastest`
 *  points a millisecond. */
export const dragScroll = { edge: 2 * sizes.touchTarget, fastest: 0.8 } as const;

/** Where the capture sends a task: how its row in a list lands. */
export const sending = {
  /** How soon after the last, in milliseconds, a task added lands quieter, dropping into place. */
  quickly: 2000,
  /** How strong the wash of its adder's colour is that a row the capture sent lands with. */
  wash: 0.1,
  /** How long, in milliseconds, the last task's row keeps its wash once the capture closes. */
  lingers: 1200,
} as const;

/** A line of typed text someone else is writing in, which others can't change meanwhile. */
export const someoneWriting = {
  /** How strong the wash of the writer's colour is over the line. */
  wash: 0.1,
  /** How wide the writer's caret is, in their colour, where they type. */
  caret: 2,
} as const;

/** The spring a move goes on with once a finger lets it go: it starts at the finger's speed and is
 *  damped just enough never to pass its mark, coming to rest in about a third of a second. */
export const letGoSpring = { stiffness: 300, mass: 1 } as const;

/** Where paper a finger drags is let go: once it's past `goesOnAt` of the way from the place it
 *  lay to the next place it can lie, it goes on there, and a flick faster than `flick` points a
 *  millisecond finishes the move however far it went. */
export type LetGoPoint = { readonly goesOnAt: number; readonly flick: number };

/** The let-go points of Foyer's drags. */
export const letGoPoints = {
  /** A paper laid over the list or put back, a quarter of its height, and a view's title pulled out
   *  to the cards, a quarter of a phone's screen. */
  pull: { goesOnAt: 0.25, flick: 0.5 },
  /** A notebook's page turning, or the row of cards moving along. */
  turn: { goesOnAt: 0.5, flick: 0.2 },
  /** A swipe along a view's title row to the place beside, a third of the row's width. */
  along: { goesOnAt: 1 / 3, flick: 0.5 },
  /** A pinch or a spread between the Calendar's papers, half of the way. */
  paper: { goesOnAt: 0.5, flick: 0.5 },
} as const satisfies Record<string, LetGoPoint>;

/** How the desk's printing follows a finger swiping along a view's title row to the place beside:
 *  it drifts with the finger at most `drift` points, and fades to `fadesTo` of its ink by the
 *  let-go point, where it's gone. */
export const placeSwipe = { drift: 24, fadesTo: 0.4 } as const;

/** What a phone's taps are felt for: something lifting into the hand, landing on a space or opened,
 *  a task ticked, a pull crossing the point where it lets go, either way, a card passing the
 *  middle of the row or the finger, a swiped line clicking into a step, and something refused. */
export type Felt = "lift" | "land" | "tick" | "cross" | "pass" | "step" | "refused";

/** How long each tap shakes the phone, in milliseconds, or the pattern of a warning, shaking and
 *  still in turn: soft for a lift, light for a landing or a tick, a click for a crossing, a card
 *  passing or a step. */
export const taps: Record<Felt, number | readonly number[]> = {
  lift: 8,
  land: 12,
  tick: 12,
  cross: 5,
  pass: 5,
  step: 5,
  refused: [24, 72, 24],
};

/** Whether the device gives taps: only a phone, on the web, where its browser can. An iPad and a
 *  desktop give none, so there the move itself is what's felt. */
export function feltOn(device: Device, app: "iPad" | "web"): boolean {
  return device === "phone" && app === "web";
}

/** How a notebook's page turns: lifted around its bound edge, seen from `perspective` times its
 *  width away, and shaded by up to `shade` of the fold's colour as it rises, and so is the page
 *  under it. */
export const pageTurn = { perspective: 4, shade: 0.6 } as const;

/** How far a button sinks while it's pressed. */
export const pressedSink = 1;

/** How a task's round tick sinks into the paper while it's pressed: shrunk to `shrink` of its size
 *  and filled with the rules' colour. */
export const pressedRing = { shrink: 0.9, fill: colours.rule } as const;

/** The line drawn through a ticked task's title, in whoever ticked it's colour: `width` points
 *  wide, reaching `beyond` points past each end of each of the title's lines, and rising `rise`
 *  points from its start, through their middles, as a hand draws it. */
export const struckLine = { width: 1.8, beyond: 2, rise: 2 } as const;

/** An item opened as a layer in front of a view: `edge` from the view's top and foot on a wide
 *  screen, Close `close.beside` its top-right corner or `close.above` it on a phone, and each layer
 *  on top a `step` further, or a `documentStep` over a task's or an event's document. */
export const layers = {
  edge: 36,
  step: { x: 30, y: 14 },
  documentStep: { x: 30, y: 26 },
  close: { beside: 14, above: 10 },
  /** A layer's shadow on the view behind it. */
  shadow: [
    { x: 0, y: 2, blur: 4, colour: "rgba(60, 48, 30, 0.18)" },
    { x: 0, y: 18, blur: 44, colour: "rgba(31, 29, 26, 0.34)" },
  ] as readonly Shadow[],
} as const;

/** A task or an event opened as its document: its head and lines `inset` from its top and sides,
 *  on a phone `phone.top` under the screen's top edge and `phone.across` from its sides, its lines
 *  `below` its head. */
export const documents = {
  inset: { top: 30, across: 34 },
  phone: { top: 15, across: 22 },
  below: 18,
  /** Its head: "Under" its parent `under.below` over the title row, a task's ring before its title
   *  `gap` apart, its second line `lines` under its title, set smaller on a phone, and ✕ at the
   *  row's end, `close.over` past its top and `close.beyond` past its side. */
  head: {
    under: {
      look: { family: "printed", weight: "regular", size: 12.5, colour: "label" },
      chevron: 12,
      gap: 4,
      below: 4,
    },
    gap: 14,
    lines: 3,
    tick: { size: 28, top: 2, line: 1.6 },
    title: { family: "typed", weight: "semiBold", size: 24, colour: "black", lineHeight: 1.25 },
    phoneTitle: 22,
    line: { family: "printed", weight: "light", size: 14, colour: "label", lineHeight: 1.3 },
    close: { over: 8, beyond: 12 },
  },
  /** Its lines, each kind's look and the space `above` it after another line, a list's lines
   *  `step` further in each step, after their marker's or ring's column, `marker` wide. */
  lines: {
    paragraph: { look: typed(15.5, "strong"), lineHeight: 22, above: 14 },
    task: { look: typed(15.5, "black"), lineHeight: 22, above: 14 },
    listed: { look: typed(15.5, "strong"), lineHeight: 22, above: 8 },
    heading1: { look: typed(20, "black", "semiBold"), lineHeight: 26, above: 21 },
    heading2: { look: typed(17.5, "black", "semiBold"), lineHeight: 23, above: 18 },
    heading3: {
      look: {
        family: "printed",
        weight: "semiBold",
        size: 11,
        colour: "label",
        letterSpacing: 0.12,
        capitals: true,
      },
      lineHeight: 14,
      above: 21,
    },
    marker: { colour: "label" },
    step: 34,
    column: 34,
    ring: 22,
  },
} as const;

function typed(
  size: number,
  colour: keyof typeof colours,
  weight: keyof typeof weights = "regular",
): TextLook {
  return { family: "typed", weight, size, colour };
}

/** How a kind of text on a card looks on a card `cards.width` points wide, and the least size it
 *  shrinks to on a smaller card. */
export type CardTextLook = TextLook & { least?: number };

/** The cards, one for each place in Foyer. A card is as tall as A-series paper of its width, and
 *  what's on it is measured here on a card `width` points wide, growing and shrinking with it;
 *  its corners, edges and shadow stay the same. */
export const cards = {
  width: 262,
  /** How tall a card is for each point of its width. */
  tallness: Math.SQRT2,
  /** How wide a card is in the row of all the cards, on each device, and in the tray. */
  front: { phone: 262, iPad: 300, desktop: 330 },
  tray: 100,
  /** A card beside the one in front is smaller and faded, `gap` points from it; one tapped
   *  lifts a little under the finger; and in the tray, the card under a task rises and grows to
   *  meet it. */
  beside: { scale: 0.86, opacity: 0.75, gap: 12 },
  lifted: { scale: 1.03 },
  risen: { raise: 14, scale: 1.08 },
  /** On a wide screen, each card in the row lies over the one before by `overlap`, turned by the
   *  next of `tilts` in degrees, and the card someone came from lies straight, `lift` higher, on
   *  top of the others. */
  row: { overlap: 134, lift: 22, tilts: [-1.5, 1, -0.5, 0.5, -1, 1.5] },
  /** How far the cards' names are under the row on a phone. */
  namesGap: 30,
  /** How far a view's title is pulled down on a wide screen before it lets go to the cards, in
   *  points rather than a share of the screen, so the pull is as short as on a phone. */
  pullOnWide: 100,
  /** How a finger holding the row keeps it moving near the screen's edge: from `within` points of
   *  it, faster the closer the finger is, up to `fastest` points a second at the edge. */
  edge: { within: 56, fastest: 900 },
  /** How far a card's name is under it in the tray. */
  nameGap: 8,
  /** How many sheets lie under each kind of card, their edges showing one point apart: a wall
   *  calendar's, a pad's, a notebook's and a ledger's. */
  sheets: { calendar: 2, inbox: 4, space: 6, budget: 6 },
  /** A card's shadow on the surface. */
  shadow: [{ x: 0, y: 14, blur: 30, colour: "rgba(60, 48, 30, 0.25)" }] as readonly Shadow[],
  /** Corners: of paper, of a pad's foot, and of a notebook's outer edge. */
  corners: { paper: 4, foot: 2, edge: 10 },
  /** The Calendar's card, a wall calendar on this month: the band it hangs from, with its hole,
   *  then its title and a row for each week, today in the middle of a box `today` across with a
   *  ring drawn around it by hand, and a dot under each day with events. */
  calendar: {
    band: 22.23,
    hole: { size: 15.72, top: 6.67 },
    holeShadow: [
      { x: 0, y: 1, blur: 2, colour: "rgba(0, 0, 0, 0.35)", inset: true },
    ] as readonly Shadow[],
    inset: 20.96,
    top: 37.05,
    gap: 10.48,
    titleGap: 7.86,
    day: 28.92,
    today: 23.27,
    todayRing: { across: 27.92, stroke: 1.28 },
    dot: 4.45,
    dotGap: 1,
  },
  /** The Inbox's card, a pad: its binding, with how many items wait and whose it is, over ruled
   *  lines, at most `lines` of them holding its first items. */
  inbox: {
    head: 33.34,
    headInset: 18.34,
    headGap: 7.86,
    chip: 20.96,
    line: 26.2,
    lineTop: 10.48,
    inset: 18.34,
    lines: 12,
  },
  /** A space's card, a notebook in its colour, `shade` darker than its tab: its spine, a label
   *  stuck on it with its name, and at its foot the chips of whoever sees it and its counts. */
  space: {
    shade: 0.06,
    spine: 11.79,
    spineShadow: "rgba(0, 0, 0, 0.12)",
    label: {
      left: 36.68,
      top: 33.34,
      width: 162.44,
      across: 13.1,
      down: 10.48,
      gap: 3.14,
      corner: 2,
      shadow: [{ x: 0, y: 1, blur: 2, colour: "rgba(60, 48, 30, 0.3)" }] as readonly Shadow[],
    },
    foot: { left: 36.68, right: 20.96, bottom: 18.52 },
    chip: 23.58,
    overlap: 5.89,
    /** The most chips a cover holds, of the first members who see the space. */
    chips: 6,
    countsOpacity: 0.92,
  },
  /** The Budget space's card, a ledger: a space's card with its corners at the spine bound,
   *  `size` along each edge and `shade` darker than its cover, and its label `labelTop` down,
   *  under the top corner. */
  budget: { corners: { size: 44, shade: 0.5 }, labelTop: 52 },
  /** An item on a card: its box, the line of the box, and the space before its title. */
  item: { box: 11.79, stroke: 1.2, gap: 7.86 },
  /** A chip's initial, for each point of the chip's width. */
  initial: 0.46,
  text: {
    /** A card's title: Calendar, or a space's name. */
    title: {
      family: "typed",
      weight: "semiBold",
      size: 19.65,
      colour: "black",
      lineHeight: 1.15,
    },
    /** Beside a title: the month. */
    detail: { family: "printed", weight: "regular", size: 11.79, colour: "label" },
    /** An item's title. */
    item: { family: "typed", weight: "regular", size: 12.31, colour: "black", lineHeight: 1.2 },
    /** The weekdays' initials over a month. */
    weekday: { family: "printed", weight: "regular", size: 10.48, colour: "faint" },
    /** A day's number in a month. */
    day: { family: "printed", weight: "regular", size: 11.27, colour: "strong", lineHeight: 1.1 },
    /** The name on a pad's binding. */
    pad: {
      family: "printed",
      weight: "semiBold",
      size: 10.48,
      colour: "page",
      letterSpacing: 0.14,
      capitals: true,
      least: 10,
    },
    /** How many items wait on a pad. */
    waiting: { family: "printed", weight: "regular", size: 11.79, colour: "rule", least: 11 },
    /** Whether a space is shared or personal, under its name. */
    kind: {
      family: "printed",
      weight: "semiBold",
      size: 9,
      colour: "label",
      letterSpacing: 0.12,
      capitals: true,
      least: 9,
    },
    /** How many tasks are open and how many notes a space holds. */
    counts: {
      family: "printed",
      weight: "regular",
      size: 12.05,
      colour: "page",
      lineHeight: 1.3,
      least: 11,
    },
    /** A card's name under it in the tray, which stays this size, and under the card risen there. */
    name: { family: "printed", weight: "regular", size: 12.5, colour: "label" },
    risenName: { family: "printed", weight: "medium", size: 12.5, colour: "strong" },
  } satisfies Record<string, CardTextLook>,
} as const;

/** A slot in the pile of papers: how far its card lies in from the view's left edge, how much of
 *  the card shows above the view's foot, and how far it's turned, in degrees. */
export type PileSlot = { left: number; shows: number; turn: number };

/** The papers a view lays over its list on a phone, waiting as cards in a pile in the view's
 *  bottom-left corner, on the capture button's row: the day's page in front, then the week and the
 *  month. A card reaches below the view's foot, so only its top shows. */
export const pile = {
  /** A card's width in the pile, and its height, most of which lies below the view's foot. */
  card: { width: 112, height: 220 },
  /** A space's notebook, or the Inbox's, waiting in the corner of its view on a phone as the
   *  pile's one card, `width` wide, with the edges of `sheets` pages under it. */
  notebook: {
    width: 124,
    sheets: 3,
    /** How wide the shade of a space's cover's spine is. */
    spine: 7,
    /** The band that keeps a space's cover shut, `right` in from its edge. */
    band: { right: 16, width: 5, opacity: 0.82 },
    /** The label stuck on a space's cover, with the notebook's name and line on it. */
    label: { left: 16, top: 14, width: 78, across: 8, down: 6, gap: 1 },
    /** The Inbox's pad: its binding, lines ruled `line` apart, and where its `words` lie. */
    pad: { binding: 14, line: 14, words: { left: 10, top: 24, right: 8 } },
  },
  /** Where the cards lie in the pile, front first. */
  slots: [
    { left: 22, shows: 98, turn: -4 },
    { left: 42, shows: 118, turn: 2 },
    { left: 62, shows: 138, turn: 7 },
  ] as readonly PileSlot[],
  /** Fanned out across the width: in from each side, apart, and, with two cards, apart around
   *  the middle; how much of each shows, the middle one of three a little higher, and the one
   *  under a finger higher still; and how each is turned, from the left. */
  fanned: {
    /** How long after the card before it each card starts to rise as they fan out, in
     *  milliseconds. */
    apart: 40,
    inset: 10,
    gap: 2,
    pairGap: 18,
    shows: 160,
    middle: 168,
    lifted: 214,
    turns: { three: [-4, 0, 4], two: [-3, 3] } as Readonly<Record<"three" | "two", number[]>>,
  },
  /** The rings a wall calendar's month hangs from, along the top of its card: how many, how far
   *  in the first is, how far apart they are, their size and how far above the card they rise. */
  rings: { count: 7, first: 10.5, apart: 16.33, width: 3, height: 11, rise: 6 },
  /** What's printed on a card: its name and the line under it, `inset` in from the card's left
   *  edge, and below them, the paper in small, `drawingTop` down. */
  inset: 10,
  nameTop: 9,
  lineTop: 26,
  drawingTop: 44,
  /** The paper in small: the day page's rules, `rule` apart from `ruleInset` in, its margin and
   *  how far it lies in, and its stickers; the days of a week or a month, `day` wide from `dayInset`
   *  in, a month's weeks `week` tall, and today in a box `today` across, ringed by hand. */
  drawing: {
    ruleInset: 6,
    ruleTop: 3,
    rule: 9,
    rules: 9,
    margin: 52,
    sticker: { width: 38, height: 8, left: 8, first: 6, apart: 14 },
    writing: { left: 60, width: 40, height: 9, first: 6, apart: 12 },
    dayInset: 6,
    day: 15.7,
    weeksTop: 12,
    week: 13,
    dayNumberInset: 2,
    dotBelow: 9,
    weekSticker: { width: 12.7, height: 6, first: 16, apart: 8 },
    today: 12,
    todayRing: { across: 14.4, stroke: 1.1 },
    dot: 3,
  },
  shadow: [
    { x: 0, y: 0, blur: 0, spread: 0.8, colour: "rgba(60, 48, 30, 0.12)" },
    { x: 0, y: -1, blur: 8, colour: "rgba(60, 48, 30, 0.12)" },
    { x: 0, y: 6, blur: 16, colour: "rgba(60, 48, 30, 0.18)" },
  ] as readonly Shadow[],
  corner: 5,
  text: {
    /** A card's name: Day page, Week or Month. */
    name: { family: "typed", weight: "semiBold", size: 12.5, colour: "black" },
    /** Under its name: what's on the day's page, the week's days, or the month. */
    line: { family: "printed", weight: "regular", size: 10.5, colour: "label" },
    /** The weekdays' initials over the month in small. */
    weekday: { family: "printed", weight: "regular", size: 7.5, colour: "faint" },
    /** A day's number in the month in small, and in the week in small. */
    monthDay: { family: "printed", weight: "regular", size: 8, colour: "strong" },
    weekDay: { family: "printed", weight: "medium", size: 8.5, colour: "strong" },
  } satisfies Record<string, TextLook>,
} as const;

/** Shadows as a CSS `box-shadow`, which React Native takes on the iPad and the web. */
export function boxShadow(shadows: readonly Shadow[]): string {
  if (shadows.length === 0) return "none";
  return shadows
    .map(
      ({ x, y, blur, spread, colour, inset }) =>
        `${inset ? "inset " : ""}${x}px ${y}px ${blur}px ${spread === undefined ? "" : `${spread}px `}${colour}`,
    )
    .join(", ");
}

/** A kind of text on a card `scale` times as wide as `cards.width`, never smaller than its least
 *  size. */
export function cardTextStyle(look: CardTextLook, scale: number): TextStyle {
  return textStyle({ ...look, size: Math.max(look.size * scale, look.least ?? 0) });
}

/** A card's shadows: the edges of the `sheets` under it, one point apart below and to its right,
 *  and its shadow on the surface. */
export function cardShadow(sheets: number): string {
  return boxShadow([...sheetEdges(sheets, { x: 1, y: 1 }), ...cards.shadow]);
}

/** The edges of `sheets` sheets lying under another, each `step` further from it than the one
 *  above, nearest first, in the colours of a page's rules and of paper in shade by turns. */
export function sheetEdges(sheets: number, step: { x: number; y: number }): Shadow[] {
  return Array.from({ length: Math.max(0, sheets) }, (_, sheet) => ({
    x: step.x * (sheet + 1),
    y: step.y * (sheet + 1),
    blur: 0,
    colour: sheet % 2 === 0 ? colours.rule : colours.shade,
  }));
}

/** The edges of a notebook's pages turned before the page open in it, `turned` of them, showing at
 *  its left one point apart, as many as `notebookPrint.bound` shows at most. */
export function turnedPages(turned: number): Shadow[] {
  return sheetEdges(Math.min(turned, notebookPrint.bound.edges), { x: -1, y: 0 });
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
