import type { TextStyle } from "react-native";
import type { Colours } from "./colours";
import { bookWeight, equallyWide } from "./letters";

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
  /** Soft at both ends, for a colour running along a row, and for a column going back into one. */
  run: [0.42, 0, 0.58, 1],
  retreat: [0.5, 0, 0.5, 1],
  /** For a move whose parts each keep a pace of their own. */
  even: [0, 0, 1, 1],
} satisfies Record<string, Curve>;

/** How things move. */
export const paces = {
  /** An item growing into its page. */
  open: { duration: 420, curve: curves.open },
  /** A page shrinking back into its item. */
  back: { duration: 360, curve: curves.open },
  /** A page sliding over the one with the link to it, and off it again. */
  link: { duration: 320, curve: curves.settle },
  /** The block of a level coming in at the left edge, once its column no longer fits. */
  block: { duration: 300, curve: curves.settle },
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
  /** A phone's status bar taking the colour of the page that comes under it. */
  top: { duration: 300, curve: curves.fade },
  /** A tick being drawn. */
  tick: { duration: 220, curve: curves.fade },
  /** The parts of the Budget's strip taking their new sizes. */
  strip: { duration: 360, curve: curves.settle },
  /** One line of words being crossed out. */
  crossOut: { duration: 160, curve: curves.fade },
  /** A row gliding to its place once others came or went above it. */
  row: { duration: 220, curve: curves.settle },
  /** A row someone else added, or one that came some other way than by typing it. */
  newRow: { duration: 200, curve: curves.settle },
  /** The knob of a switch sliding to its other end. */
  switch: { duration: 140, curve: curves.fade },
  /** The mark that shows what's inside an item turning over. */
  unfold: { duration: 160, curve: curves.fade },
  /** A month taking its place after a swipe, and a wheel after a turn. */
  turn: { duration: 240, curve: curves.settle },
  /** What stands on the iPad's keyboard, going up and down with it. */
  keyboard: { duration: 400, curve: curves.settle },
  /** A picture opening large, and going back. */
  picture: { duration: 240, curve: curves.settle },
  /** A ticked item's dab growing richer. */
  richer: { duration: 900, curve: curves.fade },
  /** The number of a habit rolling up once it's ticked, and the dab behind its mark. */
  habit: { duration: 500, curve: curves.settle },
  /** A ticked habit's paint flowing out from its side. */
  habitPaint: { duration: 1200, curve: curves.settle },
  /** The paint over the whole row of a habit as it's ticked, and on a number its paint reaches further
   *  at: how long it's there in all, and the curve it runs in on. `watercolour` says how much of that
   *  it takes to run in, and when it fades. */
  habitWash: { duration: 2600, curve: curves.settle },
  habitWashFurther: { duration: 5000, curve: curves.settle },
  /** Paint soaking into the paper and drying. */
  soak: { duration: 1100, curve: curves.settle },
  /** A row or a column of the puzzle settling on its nearest place, and one that has the cat walk on
   *  as it does. */
  slide: { duration: 200, curve: curves.settle },
  catWalk: { duration: 340, curve: curves.settle },
  /** One that slides by itself, to show how to play, and each part of the nudge of one that's held
   *  still. */
  shownSlide: { duration: 620, curve: curves.settle },
  nudge: { duration: 140, curve: curves.run },
  /** A letter of the puzzle going to its place, and those beside it making room. */
  letter: { duration: 240, curve: curves.settle },
  /** Once the puzzle is solved: its board going to its place, its loose yarn going pale, and then
   *  what the page says coming in. */
  glide: { duration: 520, curve: curves.settle },
  pale: { duration: 700, curve: curves.fade },
  told: { duration: 450, curve: curves.fade },
  /** A cloth of the puzzle coming up as it's taken, and being laid, put back where it was as it doesn't
   *  fit, and put beside the board. */
  takeCloth: { duration: 160, curve: curves.settle },
  layCloth: { duration: 150, curve: curves.settle },
  returnCloth: { duration: 260, curve: curves.settle },
  putBeside: { duration: 220, curve: curves.settle },
  /** Its hem being sewn once it's laid, and the long one being cut. */
  hem: { duration: 450, curve: curves.fade },
  snip: { duration: 420, curve: curves.run },
  /** A number on the board counting down, shrinking away, and shaking its head. */
  counts: { duration: 260, curve: curves.fade },
  shrinks: { duration: 240, curve: curves.retreat },
  shakes: { duration: 300, curve: curves.even },
  /** The cat breathing, lifting as a cloth goes under it, and all of the end of the blanket, whose
   *  parts `blanketEnds` lists. */
  breathes: { duration: 3600, curve: curves.even },
  stirs: { duration: 450, curve: curves.even },
  blanketEnds: { duration: 2300, curve: curves.even },
  /** A cloth that lays itself, to show how to play, and scissors that cut one. */
  shownCloth: { duration: 650, curve: curves.settle },
  shownSnip: { duration: 700, curve: curves.run },
} satisfies Record<string, Pace>;

/** How long a button is held before it runs on by itself, and how long each step takes from then on,
 *  in milliseconds. */
export const running = { after: 400, each: 90 } as const;

/** How long the puzzle stays as it is once it's solved, before its board goes to its place, and what
 *  the small boards that show how to play wait before they start, from one to the next, and between
 *  their slides, in milliseconds. */
export const puzzleWaits = { solved: 260, first: 900, next: 260, between: 1500 } as const;

/** When each part of the end of the blanket starts after its last cloth came down, and how long it
 *  takes, in milliseconds. Each thread of the fringe drops, and light reaches each square further on,
 *  `each` some time after the one before. */
export const blanketEnds = {
  seam: { after: 380, lasts: 1100 },
  fringe: { after: 780, each: 18, lasts: 300 },
  light: { after: 1080, each: 70, lasts: 600 },
  awake: { after: 1200, lasts: 500 },
} as const;

/** What the small boards that show how to play Blanket wait before their first cloth, between two, and
 *  once it's finished, and how long after the ones nearest to where a cloth came down a number that's
 *  done shrinks away, for each square between them, in milliseconds. */
export const blanketWaits = { first: 700, between: 500, last: 2800, ripple: 50 } as const;

/** How long the last word of the puzzle is read before it counts as solved, and what the example of
 *  how letters are handed on waits before it starts, between two letters and once it's done, in
 *  milliseconds. */
export const letterWaits = { read: 400, first: 1300, between: 1500, done: 3200 } as const;

/** One part of a longer move: how long after the move starts it does, and its pace. */
export type Part = { after: number; pace: Pace };

/** How a document opens beside another, closes there, takes the place of another, or arrives by a
 *  link and leaves again: the row's colour, then the column, then its words, one step `each` some
 *  time after the last, while the other columns make room. */
export const besideMoves = {
  opening: {
    lasts: 580,
    row: { after: 0, pace: { duration: 190, curve: curves.run } },
    room: { after: 40, pace: { duration: 300, curve: curves.settle } },
    column: { after: 130, pace: { duration: 330, curve: curves.settle } },
    words: { after: 235, pace: { duration: 200, curve: curves.fade } },
  },
  closing: {
    lasts: 410,
    words: { after: 0, pace: { duration: 110, curve: curves.fade } },
    column: { after: 30, pace: { duration: 250, curve: curves.retreat } },
    row: { after: 110, pace: { duration: 160, curve: curves.run } },
    room: { after: 110, pace: { duration: 300, curve: curves.settle } },
  },
  replacing: {
    lasts: 480,
    gone: { after: 0, pace: { duration: 130, curve: curves.fade } },
    row: { after: 0, pace: { duration: 190, curve: curves.run } },
    room: { after: 40, pace: { duration: 300, curve: curves.settle } },
    words: { after: 130, pace: { duration: 200, curve: curves.fade } },
  },
  arriving: { after: 60, pace: { duration: 320, curve: curves.settle } },
  leaving: { after: 30, pace: { duration: 250, curve: curves.retreat } },
  each: 24,
  steps: 6,
  /** How far the words come from, and a page that a link opens. */
  wordsFrom: 10,
  linkFrom: 120,
} as const;

const gabarito = { family: "Gabarito", grown: 0.51 / 0.488 };
const shantell = { family: "Shantell Sans", grown: 0.49 / 0.494 };
const devicesOwn = { family: equallyWide, grown: 1 };

/** The names of the fonts' families, as the fonts are loaded under. */
export const families = { gabarito: gabarito.family, shantell: shantell.family };

type Set = {
  face: typeof gabarito;
  size: number;
  line: number;
  weight: 400 | 450 | 500 | 600 | 700;
  colour: keyof Colours & ("ink" | "onInk" | "strong" | "label" | "pencil" | "red");
  closerLetters?: number;
  widerLetters?: number;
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
  /** What a kind of the Budget or a heading comes to: on a row, beside a kind's name, and under a
   *  page's title. */
  sum: { face: gabarito, size: 16, line: 22, weight: 600, colour: "ink" },
  besideHeading: { face: gabarito, size: 14, line: 20, weight: 400, colour: "label" },
  underTitle: { face: gabarito, size: 16, line: 20, weight: 400, colour: "label" },
  /** What's left each month, under the strip of the Budget, and how much that is. */
  left: { face: gabarito, size: 15, line: 20, weight: 400, colour: "label" },
  leftAmount: { face: gabarito, size: 15, line: 20, weight: 600, colour: "ink" },
  /** An amount as someone types it on a panel's keys, and what's on a key. */
  typedAmount: { face: gabarito, size: 28, line: 34, weight: 600, colour: "ink" },
  key: { face: gabarito, size: 22, line: 28, weight: 500, colour: "ink" },
  /** What a Debt owes, or its rate, as someone types it. */
  typedOwed: { face: gabarito, size: 18, line: 23, weight: 600, colour: "ink" },
  /** One of a few short choices in a panel. */
  smallChoice: { face: gabarito, size: 15, line: 20, weight: 500, colour: "ink" },
  /** The name of a draft of the Budget, on its card. */
  draftName: { face: gabarito, size: 17, line: 24, weight: 600, colour: "pencil" },
  /** The name of a page above on a wide screen, down its block. */
  block: { face: gabarito, size: 16, line: 22, weight: 600, colour: "ink" },
  /** Under an item's name, and the smallest anything is written. */
  detail: { face: gabarito, size: 13, line: 20, weight: 400, colour: "label" },
  /** The line under an item's title, which says when it is and where it lives. */
  facts: { face: gabarito, size: 15, line: 24, weight: 400, colour: "label" },
  /** What's wrong, for someone to put right. */
  problem: { face: gabarito, size: 16, line: 23, weight: 400, colour: "red" },
  /** What an item of the Budget is, in one sentence. */
  sentence: { face: gabarito, size: 15, line: 28, weight: 400, colour: "label" },
  /** What a field on a page is for, or what stands under these words. */
  fieldLabel: { face: gabarito, size: 15, line: 22, weight: 400, colour: "label" },
  /** The code that connects an app, for someone to compare, and as they type it. */
  code: { face: gabarito, size: 36, line: 46, weight: 700, colour: "ink", widerLetters: 0.06 },
  typedCode: { face: gabarito, size: 32, line: 40, weight: 700, colour: "ink", widerLetters: 0.06 },
  /** Longer text, as someone wrote it. */
  text: { face: shantell, size: 16, line: 26, weight: 450, colour: "strong" },
  /** What's copied letter for letter, such as a key, in the device's own letters of one width. */
  exact: { face: devicesOwn, size: 15, line: 23, weight: 400, colour: "ink" },
  /** A line of longer text in what search found. */
  said: { face: shantell, size: 15, line: 22, weight: 450, colour: "strong" },
  /** The menu's rows. */
  menuRow: { face: gabarito, size: 17, line: 22, weight: 500, colour: "ink" },
  /** What unfolds the menu's archived spaces. */
  menuFold: { face: gabarito, size: 15, line: 22, weight: 400, colour: "label" },
  /** Under the name of a row that leads to a page. */
  underRow: { face: gabarito, size: 15, line: 21, weight: 400, colour: "label" },
  /** The name of a game of the daily puzzle, in its row, and what that says once it's solved. */
  gameName: { face: gabarito, size: 20, line: 26, weight: 600, colour: "ink" },
  gameSolved: { face: gabarito, size: 15, line: 21, weight: 600, colour: "ink" },
  /** The page's title once it's in the bar. */
  barTitle: { face: gabarito, size: 18, line: 24, weight: 600, colour: "ink" },
  /** The names of the pages above, in the bar. */
  above: { face: gabarito, size: 15, line: 22, weight: 500, colour: "label" },
  /** What a button says. */
  button: { face: gabarito, size: 15, line: 22, weight: 600, colour: "ink" },
  /** What a button as wide as its page says. */
  wideButton: { face: gabarito, size: 16, line: 22, weight: 600, colour: "ink" },
  /** What a button with a page to itself says. */
  largeButton: { face: gabarito, size: 17, line: 24, weight: 600, colour: "ink" },
  /** The first letter of someone's name, on the colour of their pen. */
  initial: { face: gabarito, size: 17, line: 20, weight: 700, colour: "onInk" },
  /** The question a dialog asks. */
  question: { face: gabarito, size: 20, line: 26, weight: 600, colour: "ink" },
  /** A tool that's not set, and one that is, whose word is its value. */
  tool: { face: gabarito, size: 15, line: 22, weight: 400, colour: "label" },
  toolSet: { face: gabarito, size: 15, line: 22, weight: 700, colour: "ink" },
  /** The letter on the tool that says what a line is: a heading's, a small one's, and a bullet. */
  toolHeading: { face: gabarito, size: 18, line: 22, weight: 700, colour: "ink" },
  toolSmallHeading: { face: gabarito, size: 14, line: 22, weight: 700, colour: "ink" },
  toolBullet: { face: gabarito, size: 20, line: 22, weight: 700, colour: "ink" },
  /** What someone can choose that's explained under it, and the explanation. */
  explained: { face: gabarito, size: 16, line: 21, weight: 500, colour: "ink" },
  explanation: { face: gabarito, size: 13, line: 18, weight: 400, colour: "label" },
  /** What a card shows, beside the way back to what it showed first. */
  cardTitle: { face: gabarito, size: 16, line: 22, weight: 600, colour: "ink" },
  /** What a card asks before it does something, and what would happen then. */
  asked: { face: gabarito, size: 17, line: 23, weight: 600, colour: "ink" },
  happens: { face: shantell, size: 15, line: 22, weight: 450, colour: "strong" },
  /** What a field of a panel is, what it says, and what it says once it's set. */
  fieldName: { face: gabarito, size: 12, line: 16, weight: 400, colour: "label" },
  field: { face: gabarito, size: 15, line: 20, weight: 400, colour: "label" },
  fieldSet: { face: gabarito, size: 15, line: 20, weight: 700, colour: "ink" },
  /** What someone can pick in a panel, and the name of the month it shows. */
  choice: { face: gabarito, size: 16, line: 22, weight: 500, colour: "ink" },
  month: { face: gabarito, size: 16, line: 22, weight: 600, colour: "ink" },
  /** What someone puts together in a panel, said in words, and a number that goes up and down. */
  putTogether: { face: gabarito, size: 16, line: 21, weight: 700, colour: "ink" },
  stepped: { face: gabarito, size: 17, line: 22, weight: 700, colour: "ink" },
  /** What a panel offers beside, such as "Today". */
  beside: { face: gabarito, size: 14, line: 20, weight: 600, colour: "ink" },
  /** What a part of a panel is about, such as when something starts. */
  part: { face: gabarito, size: 14, line: 20, weight: 400, colour: "label" },
  /** The days of a month. */
  day: { face: gabarito, size: 16, line: 28, weight: 400, colour: "ink" },
  dayChosen: { face: gabarito, size: 16, line: 28, weight: 700, colour: "ink" },
  /** The number of a day of the calendar's month, and what's in it: something with a time or a name,
   *  and something that lasts several days. */
  monthDay: { face: gabarito, size: 15, line: 28, weight: 600, colour: "ink" },
  inDay: { face: gabarito, size: 12, line: 15, weight: 500, colour: "ink" },
  /** What another calendar has on a day, which the calendar only shows. */
  onlyShownInDay: { face: gabarito, size: 12, line: 15, weight: 400, colour: "label" },
  overDays: { face: gabarito, size: 12, line: 14, weight: 500, colour: "ink" },
  /** Above the hours of a week: the number of a day, and what it says beside that, such as how many
   *  tasks it has. */
  weekDay: { face: gabarito, size: 22, line: 28, weight: 600, colour: "ink" },
  inWeek: { face: gabarito, size: 13, line: 18, weight: 400, colour: "label" },
  /** The number of a day in a month as small as one that's beside something. */
  smallDay: { face: gabarito, size: 16, line: 34, weight: 500, colour: "ink" },
  /** What's named above the hours of a day. */
  aboveHours: { face: gabarito, size: 15, line: 28, weight: 500, colour: "strong" },
  /** An hour, something at one, and when it starts and ends. */
  hour: { face: gabarito, size: 12, line: 12, weight: 400, colour: "label" },
  atHour: { face: gabarito, size: 15, line: 20, weight: 500, colour: "ink" },
  hours: { face: gabarito, size: 13, line: 20, weight: 400, colour: "strong" },
  /** What's at an hour that Foyer only shows. */
  onlyShown: { face: gabarito, size: 15, line: 20, weight: 400, colour: "label" },
  /** How many days or weeks in a row someone did a habit, on its row and on its page, and what's
   *  beside that. */
  habitCount: {
    face: gabarito,
    size: 29,
    line: 36,
    weight: 700,
    colour: "ink",
    closerLetters: 0.02,
  },
  habitCountLarge: {
    face: gabarito,
    size: 72,
    line: 80,
    weight: 700,
    colour: "ink",
    closerLetters: 0.02,
  },
  habitUnit: { face: gabarito, size: 13, line: 15, weight: 400, colour: "ink" },
  habitUnitLarge: { face: gabarito, size: 20, line: 26, weight: 600, colour: "ink" },
  habitTotal: { face: gabarito, size: 15, line: 21, weight: 400, colour: "ink" },
  /** The number a wheel is on, and those around it. */
  wheel: { face: gabarito, size: 19, line: 32, weight: 600, colour: "ink" },
  wheelBeside: { face: gabarito, size: 16, line: 32, weight: 400, colour: "label" },
  /** The initial of someone who's writing. */
  writerInitial: { face: gabarito, size: 12, line: 22, weight: 700, colour: "onInk" },
  /** Under a large mark that's pressed, such as a colour or a space to send something to. */
  underMark: { face: gabarito, size: 13, line: 16, weight: 500, colour: "ink" },
  /** How many rows are chosen. */
  chosenCount: { face: gabarito, size: 15, line: 22, weight: 500, colour: "ink" },
  /** What a picture shows, under it, and under one that's opened. */
  caption: { face: shantell, size: 15, line: 22, weight: 450, colour: "label" },
  openedCaption: { face: shantell, size: 17, line: 25, weight: 450, colour: "ink" },
  /** Over a picture, such as that it's being sent. */
  onPicture: { face: gabarito, size: 13, line: 18, weight: 500, colour: "ink" },
  /** What the small boards of the puzzle show, beside them. */
  shows: { face: gabarito, size: 16, line: 22, weight: 400, colour: "strong" },
  /** A letter of the puzzle, which its tile sets as large as there's room for. */
  letter: { face: gabarito, size: 27, line: 50, weight: 600, colour: "ink" },
  /** What a message says. */
  message: { face: gabarito, size: 15, line: 20, weight: 500, colour: "onInk" },
} satisfies Record<string, Set>;

/** A kind of words. */
export type TextKind = keyof typeof kinds;

/** The smallest a name gets for its longest word to fit on a line, however large the person has text
 *  set: as small as the smallest words are for most people. */
export const leastName = kinds.detail.size * gabarito.grown;

/** Where words can be on a wide screen: on a column, whose titles are larger, or in the list of the
 *  places and the spaces beside the columns, whose rows are smaller. */
export type Beside = "column" | "sidebar";

const kindsBeside = {
  column: {
    placeTitle: { ...kinds.placeTitle, size: 40, line: 44 },
    itemTitle: { ...kinds.itemTitle, size: 31, line: 36 },
    monthDay: { ...kinds.monthDay, size: 18, line: 26 },
    inDay: { ...kinds.inDay, size: 13, line: 18 },
    onlyShownInDay: { ...kinds.onlyShownInDay, size: 13, line: 18 },
    overDays: { ...kinds.overDays, size: 13, line: 18 },
    atHour: { ...kinds.atHour, size: 13, line: 16 },
    onlyShown: { ...kinds.onlyShown, size: 13, line: 16 },
    hours: { ...kinds.hours, size: 12, line: 16 },
    shows: { ...kinds.shows, size: 17, line: 25 },
  },
  sidebar: {
    wordmark: { ...kinds.wordmark, size: 24, line: 28 },
    menuRow: { ...kinds.menuRow, size: 15, line: 20 },
    menuFold: { ...kinds.menuFold, size: 14, line: 20 },
    above: { ...kinds.above, size: 14, line: 20, weight: 400 },
  },
} satisfies Record<Beside, Partial<Record<TextKind, Set>>>;

/** How each kind of words is set, in `colours`, `scale` times as large as usual, on a page that fills
 *  the screen or in a place of a wide one. Each family is drawn a little larger than its size says,
 *  so that both look the same size. */
export function textIn(
  colours: Colours,
  scale: number,
  place?: Beside,
): Record<TextKind, TextStyle> {
  const all = { ...kinds, ...(place && kindsBeside[place]) };
  const styles = Object.entries(all).map(([kind, set]: [string, Set]) => [
    kind,
    {
      fontFamily: set.face.family,
      fontSize: set.size * set.face.grown * scale,
      lineHeight: set.line * scale,
      fontWeight: set.weight === 450 ? bookWeight : set.weight,
      color: colours[set.colour],
      fontVariant: ["lining-nums"],
      ...(set.closerLetters ? { letterSpacing: -set.closerLetters * set.size * scale } : {}),
      ...(set.widerLetters ? { letterSpacing: set.widerLetters * set.size * scale } : {}),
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
  /** Between two names in a day of the month. */
  names: 2,
  /** Between two things side by side. */
  beside: 10,
  /** Between two buttons as wide as their page, one above the other. */
  wideButtons: 8,
  /** Around what's at an hour of the calendar: to its sides, and above it, in one that's short
   *  too. */
  besideBlock: 10,
  aboveBlock: 5,
  aboveShortBlock: 2,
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
  /** A button as wide as its page, and what someone types in above one: a name, and a code. */
  wideButton: 48,
  field: 48,
  codeField: 64,
  /** Each of a few choices side by side. */
  choice: 38,
  /** The round mark of someone in the household. */
  person: 30,
  /** What slides along a slider, and the groove it slides in, which a bar fills too. */
  knob: 16,
  groove: 8,
  /** A switch, its knob, and how far the knob stays from the switch's edge. */
  switchWidth: 44,
  switchHeight: 26,
  switchKnob: 19,
  switchInset: 2,
  /** The strip of what comes in each month, and the bar of how much of a whole something is. */
  strip: 62,
  shareBar: 14,
  /** The dot that says something needs a look. */
  dot: 9,
  /** The dot at the start of the line that says when it is now. */
  nowDot: 8,
  /** The mark in front of an item. */
  mark: 22,
  /** The mark of a task in a block of the calendar. */
  blockMark: 14,
  /** How tall an hour of the calendar is, and a block under which everything's on one line. */
  hour: 44,
  shortBlock: 50,
  /** The mark in front of an item's title. */
  titleMark: 24,
  /** The bar at the top of a page, under what the device draws there. */
  bar: 51,
  /** From the bar's bottom to the page's title. */
  underBar: 22,
  /** How wide the menu is. */
  menu: 306,
  /** The toolbar over the keyboard, and a tool on it. */
  toolbar: 46,
  footToolbar: 48,
  tool: 36,
  /** What a list over the toolbar leaves of the page, for the line someone types. */
  typedLine: 54,
  /** What a tool opens, where the keyboard was never seen. */
  panel: 292,
  /** The row of a habit, its mark, and its number on its page. */
  habit: 60,
  habitMark: 40,
  habitCount: 116,
  /** A colour a space can have, and a choice that's explained. */
  colour: 72,
  explained: 58,
  /** A space to send something to, and what can be done with the rows someone chose. */
  spaceTile: 74,
  tile: 56,
  /** The tallest a picture is on a page, and the widest its caption. */
  picture: 320,
  caption: 480,
  /** A picture that search found, at the end of its row. */
  foundPicture: 64,
} as const;

/** How wide a window is, in points, once it shows documents side by side: two of them, and three. */
export const widths = { two: 700, three: 1280 } as const;

/** The sizes and the space a column of a wide screen has in place of those of a page that fills a
 *  phone. */
export const columnSizes = {
  bar: 52,
  underBar: 12,
  add: 54,
  hour: 50,
  shortBlock: 40,
} as const;
export const columnSpacing = {
  pageEnd: 92,
  besideBlock: 7,
  aboveBlock: 4,
  aboveShortBlock: 3,
} as const;

/** The same for the list of the places and the spaces beside the columns. */
export const sidebarSizes = { menuRow: 40 } as const;

/** The columns of a wide screen, and what's beside them. */
export const beside = {
  /** From the window's edges to the columns, and from one to the next. */
  edge: 12,
  gap: 10,
  /** How much further a page that a link opened stands. */
  apart: 16,
  /** The names of the places and the spaces, and their pictures alone. */
  sidebar: 224,
  icons: 62,
  betweenIcons: 1,
  /** The menu that opens over the page from the pictures. */
  menu: 264,
  /** The block of a level that no longer fits, how round it is, and from one to the next. */
  block: 46,
  blockCorner: 14,
  blockGap: 6,
  /** The widest the words of a page get, and how far they stay from its edges. */
  words: 720,
  aroundWords: 8,
  /** What stays at a column's foot: how far from it the button that adds, what floats there and a
   *  message are, the widest a card or a bar there gets, and the narrowest a card can be, for the
   *  days of a month to stay apart in it. */
  add: 18,
  foot: 14,
  message: 22,
  aroundFoot: 10,
  betweenFoot: 8,
  card: 380,
  leastCard: 200,
  footBar: 520,
  leastMessage: 260,
  mostMessage: 560,
  /** The card search opens in, and how far from the window's top. */
  search: 600,
  aboveSearch: 110,
} as const;

/** A page by itself, without the menu, such as the one that connects an app: how far its title is
 *  from the top of a phone and of a wider screen, and how wide it is there. */
export const alone = { top: 16, wideTop: 84, width: 460 } as const;

/** How many times the width of another column the calendar takes, with one document beside it and
 *  with two, once the window is wide enough for it. */
export const calendarShares = { from: 900, besideOne: 2.1, besideTwo: 1.6 } as const;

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
  /** A short list over the page, and one that stands on the toolbar at a column's foot. */
  list: 16,
  listCard: 18,
  /** Rows of the menu. */
  row: 11,
  /** What's at an hour of the calendar. */
  block: 9,
  /** What Foyer only shows, which is almost square. */
  onlyShown: 3,
  /** Messages. */
  message: 14,
  /** The ring around a row that reaches the edges of its page, while the keyboard is on it. */
  ringedRow: 14,
  /** A picture on a page, one that's opened, and a small one that search found. */
  picture: 12,
  openedPicture: 10,
  foundPicture: 10,
  /** Tools, and what can be picked in a panel. */
  tool: 12,
  /** The strip of the Budget, its parts, and the bars of its rows. */
  strip: 12,
  part: 7,
  shareBar: 5,
  /** The keys of a panel. */
  key: 8,
  /** Around what's copied letter for letter, and around a line of it. */
  exact: 14,
  exactLine: 8,
  /** What someone types in on a page: a name, and a code. */
  field: 12,
  codeField: 14,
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
  /** What leads to a page: the arrow at the end of a row, and the mark of a line that's a link. */
  leading: 2.2,
  /** The three dots that open what's rarely done to a page. */
  dots: 2.8,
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
  /** Around what someone types in. */
  field: 1.5,
  /** Around a switch. */
  switch: 1.5,
  /** A tick, and one beside the mark of a habit. */
  tick: 2.4,
  habitTick: 2.6,
  /** The tick on the picture of a game that's solved. */
  gameTick: 2.8,
  /** Around one of the coats of the dab behind the mark of a habit. */
  habitDab: 1.2,
  /** A bold letter, drawn around its outline. */
  bold: 0.55,
  /** The caret of someone else who's writing. */
  caret: 1.5,
  /** Under the name of something that's linked. */
  link: 1.5,
  /** Where a row someone holds would land. */
  landing: 3,
  /** The line across a day's hours that says when it is now. */
  now: 2,
  /** The small arrow of what people change outside Foyer. */
  outside: 1.6,
  /** The edge in a space's colour before a name in the month. */
  nameEdge: 2,
  /** The small ring before how many tasks a day has. */
  count: 1.5,
  /** The outline of something at an hour while someone names it, or while its card is open. */
  naming: 2,
  /** Words crossed out. */
  crossOut: 1.9,
  /** Around what the keyboard is on. */
  focus: 2,
} as const;

/** The quilt of someone's habits, whose squares are the days of a year. */
export const quilt = {
  weeks: 53,
  /** The fewest weeks in sight at once, and about how wide each is where there's room for more. */
  leastInSight: 13,
  week: 27,
  /** How far a day's square stays from the edges of its place, and how round it is, as shares of how
   *  wide each is. */
  inset: 0.045,
  corner: 0.22,
  /** The names of the months, over the squares, and the least between where two start. */
  months: 21,
  betweenMonths: 30,
  /** How far its last weeks in sight fade on a wide page. */
  fades: 56,
} as const;

/** The row of a game of the daily puzzle: how tall it is, its picture, the tick on that once it's
 *  solved, and how much of the row its paint reaches over then, with how rich it is. */
export const gameRow = {
  height: 88,
  picture: 60,
  tick: 32,
  paint: { reach: 0.45, number: 3 },
} as const;

/** The board of the daily puzzle. */
export const puzzleBoard = {
  /** The widest it gets, on a phone, on a wide screen, and there in one column once it's solved. */
  onPhone: 470,
  onWide: 720,
  solvedAlone: 640,
  /** The widest one with what's played beside it gets. */
  withBeside: 1080,
  /** How far it stays from the edges of a phone. */
  aside: 6,
  /** What's kept above it for the name of the twist, and under it for the buttons. */
  twist: 28,
  underTwist: 8,
  under: 46,
  /** How much of the yarn left loose shows once it's solved. */
  looseYarn: 0.3,
} as const;

/** The words of the daily puzzle: how wide their board gets, and how far it stays from the edges of
 *  the room on a phone. */
export const puzzleWords = {
  widest: 640,
  aside: 6,
  /** How tall a letter gets. */
  letter: { onPhone: 60, onWide: 72 },
  /** How much larger a letter is while it's held. */
  held: 1.06,
  /** How thick the arrows are, whatever the size of the text, and how much they show. */
  arrows: { thick: 1.8, shows: 0.6 },
  /** The example in how to play: its size, and the room around it and between its words. */
  example: {
    onPhone: { width: 330, letter: 44 },
    onWide: { width: 420, letter: 56 },
    above: 6,
    under: 14,
    row: 7,
  },
} as const;

/** The two columns the page has once there's room for them beside the menu: what's said on the left,
 *  and the board or the instructions on the right. */
export const puzzleColumns = { from: 900, said: 330, between: 36, widest: 1130 } as const;

/** How to play the puzzle, on a phone and on a wide screen: how wide the small boards are, by how many
 *  there are, or one alone, how far that one goes past the edge of its words, and what's between a
 *  board and its words. The words go under their board where it leaves them less than `words`. */
export const puzzleHelp = {
  onPhone: { board: 128, ofFour: 104, alone: 240, past: 14, between: 18, row: 10, rowOfFour: 7 },
  onWide: { board: 176, ofFour: 140, alone: 420, past: 20, between: 32, row: 10, rowOfFour: 7 },
  words: 140,
  widest: 620,
} as const;

/** How much of each thing's paint shows. */
export const watercolour = {
  /** How wide and tall the paint of a place is drawn, and an item's dab, on a screen whose device
   *  keeps `under` points at its top. */
  band: { width: 390, height: 190 },
  dab: { width: 210, height: 130 },
  under: 47,
  /** How far down a page the colour that the device draws above it reaches, ever paler. */
  meets: 32,
  /** How rich an item's dab is, and the second one over it once the item is ticked. */
  open: { boost: 0.5, core: 0, soft: 0 },
  ticked: { boost: 0.6, core: 0.2, soft: -0.28 },
  /** Paint that words lie on: the least contrast that ink keeps with it, and how much of its pigment is
   *  taken up where it's about its deepest, as measured on paint of every colour. */
  underWords: { contrast: 4.5, deepest: 1.15 },
  /** A ticked habit's paint: how wide it is at `least`, what it `leaves` of its row at its furthest,
   *  how much of it shows, and how faintly, as it starts to flow out, and how strong it is, where the
   *  words on it allow that, and how it's mixed, in a household that left its paint as it was. */
  habit: {
    row: { least: 150, leaves: 40, fades: 28 },
    count: { least: 0.55 },
    startsFrom: 0.3,
    startsAt: 0.3,
    strength: { least: 0.55, most: 0.9 },
    mixed: { edges: 0.5, colours: 0.12, variety: 0.5, blooms: 0.35 },
    /** Its long edges on paint `across` points wide, and in proportion on wider paint: from `least` to
     *  `most` points in, with `turns` of up to so many points between places `apart` from each other. */
    edges: { across: 60, least: 0.6, most: 5.5, turns: 1.7, apart: 9 },
    /** The paint over the whole row as it's ticked. How long it takes to run in, and when it starts to
     *  fade, are shares of the time it's there. How tall it's painted, how much of that is above the
     *  row, and how far it fades at the top and the bottom are shares of the row's height. */
    wash: {
      runsIn: 0.35,
      fadesFrom: 0.65,
      startsAt: 0.4,
      strength: { usual: 0.45, further: 0.62 },
      mixed: { edges: 0.5, colours: 0.3, variety: 0.5 },
      tall: 2.5,
      above: 0.23,
      fades: { top: 0.25, bottom: 0.3 },
    },
    /** The dab behind its mark: how opaque each of its coats is at first, and once the habit's number
     *  is as high as `richest`, and how much more so the thin outline of its second coat is. */
    dab: { least: 0.13, most: 0.2, richest: 12, outline: 1.5 },
  },
} as const;
