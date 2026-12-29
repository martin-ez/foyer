/** One colour as the light and the dark draw it. */
export type Pair = readonly [light: string, dark: string];

/** What a place, a space or a person is known by, whose paint, marks and panels take its colour. */
export type Hue =
  | "terracotta"
  | "sage"
  | "berry"
  | "slate"
  | "ochre"
  | "plum"
  | "teal"
  | "moss"
  | "today"
  | "calendar"
  | "inbox"
  | "habits";

/** Who ticked a task, as the colour of their pen. */
export type Pen = "blue" | "orange" | "green";

const paperAndInk = {
  /** Under the page, and the menu. */
  desk: ["#ECE6DA", "#161411"],
  /** Every document. */
  paper: ["#FBF8F1", "#211E1A"],
  /** Fields and cards. */
  card: ["#FFFDF8", "#2D2924"],
  /** Around cards, and between a page and the desk. */
  edge: ["#D8CDBA", "#40392F"],
  /** Lines that divide. */
  rule: ["#DDD5C7", "#37322A"],
  /** The row someone is on. */
  chosen: ["#DAD3C2", "#3A342C"],
  /** Over the rows someone chose. */
  selected: ["rgba(110,90,50,.14)", "rgba(222,204,166,.14)"],
  /** Behind the words someone searched for. */
  match: ["rgba(110,90,50,.2)", "rgba(222,204,166,.24)"],
  /** Behind a few choices side by side. */
  choices: ["rgba(110,90,50,.12)", "rgba(222,204,166,.12)"],
  /** What a slider or a bar hasn't filled. */
  groove: ["rgba(110,90,50,.16)", "rgba(222,204,166,.16)"],
  /** Titles, items and main buttons. */
  ink: ["#1F1D1A", "#EFE8DA"],
  /** What's written on ink. */
  onInk: ["#FFFDF8", "#2D2924"],
  /** Longer text. */
  strong: ["#3D3830", "#D2C9B9"],
  /** Details, and items that are done or over. */
  label: ["#625B50", "#ADA392"],
  /** What's barely there, such as the name of something without one. */
  faint: ["#8C8477", "#958B7B"],
  /** Under words that open something. */
  underline: ["#B9B1A3", "#625A4D"],
  /** The number of a day that went by, and what was already grey before it was over. */
  past: ["#7A7266", "#9E9484"],
  /** Behind the hours of today. */
  today: ["rgba(200,150,60,.05)", "rgba(200,150,60,.05)"],
  /** What Foyer only shows, such as an event from another Google calendar, with the lines hatched
   *  over it and its dashed edge. */
  onlyShown: ["#F6F2E9", "#262320"],
  hatching: ["rgba(90,80,62,.11)", "rgba(214,198,162,.11)"],
  dashes: ["#A79E8F", "#7C7365"],
  /** The dots a line is taken hold of by. */
  grip: ["#8C8477", "#958B7B"],
  /** What a draft of the Budget changes, as in blue pencil, and around the draft itself. */
  pencil: ["#2255AA", "#8DB2EE"],
  pencilEdge: ["#C5D0E4", "#3B4A65"],
  /** An amount a draft makes another, crossed out. */
  crossedOut: ["#7A7266", "#9E9484"],
  /** Under each row of the Budget. */
  rowRule: ["#EAE2D2", "#332E27"],
  /** What comes in, as the strip of the Budget draws it, and around it. */
  strip: ["rgba(255,253,248,.55)", "rgba(45,41,36,.55)"],
  stripEdge: ["#DDD3C0", "#3C362E"],
  /** Behind a bar that says how much of a whole something is. */
  barGroove: ["rgba(110,90,50,.075)", "rgba(222,204,166,.075)"],
  /** A day of the quilt on which nothing was done. */
  bareDay: ["rgba(110,90,50,.08)", "rgba(222,204,166,.09)"],
  /** A square of the puzzle, one that's held still, and one that slides with those beside it. */
  square: ["#F0EBE1", "#312D26"],
  heldSquare: ["#E1D8C6", "#463F33"],
  tiedSquare: ["#EADFE4", "#3D3039"],
  /** A letter of the puzzle that another word handed on, what's written on it, and a letter of a word
   *  that's done. */
  handedLetter: ["#E9CF9D", "#7A6033"],
  onHandedLetter: ["#3A2C10", "#FFF3DA"],
  doneLetter: ["#CFE2DD", "#2B4A46"],
  /** Under a letter that's held over the board. */
  letterShadow: ["rgba(60,48,30,.2)", "rgba(0,0,0,.34)"],
  /** The letter handed down in the picture of the game, and what's written on the two tiles there. */
  handedDown: ["#E9CF9D", "#D9B677"],
  onHandedDown: ["#1F1D1A", "#1F1D1A"],
  onHandedFrom: ["#FFFDF8", "#1F1D1A"],
  /** The puzzle's yarn that belongs to no button, and over any yarn, the shade of its twist and the
   *  light on it. */
  looseYarn: ["#D8CDBA", "#4C453A"],
  yarnShade: ["rgba(0,0,0,.16)", "rgba(0,0,0,.16)"],
  yarnLight: ["rgba(255,255,255,.16)", "rgba(255,255,255,.16)"],
  /** The groove of a button, and the light on a bead. */
  buttonGroove: ["rgba(255,255,255,.35)", "rgba(255,255,255,.35)"],
  shine: ["rgba(255,255,255,.6)", "rgba(255,255,255,.6)"],
  /** What a cloth of the puzzle is woven with beside its colour, and the colour of its own that the
   *  last of eight has. */
  weft: ["#FFFFFF", "#000000"],
  brownCloth: ["#8A7355", "#8A7355"],
  /** Where the bands cross on the picture of a blanket. */
  crossing: ["#4A3A42", "#C9C3D0"],
  /** The thread of a hem and what a number lies on, the number, and one with too many cloths. */
  thread: ["#FFFDF8", "#EFE8DA"],
  number: ["#1F1D1A", "#1F1D1A"],
  tooMany: ["#B0302A", "#B0302A"],
  /** Around the puzzle's cats, and the fur of the black one. */
  catEdge: ["#FBF8F1", "#75695A"],
  blackFur: ["#2A2622", "#0F0D0B"],
  /** What needs someone's attention. */
  red: ["#B0302A", "#E67C70"],
  /** Around what the keyboard is on. */
  focus: ["#3A6EA5", "#7FA9DB"],
  /** Under what lies over the page. */
  shadow: ["rgba(60,48,30,.34)", "rgba(0,0,0,.34)"],
  /** Under what someone holds over the page. */
  heldShadow: ["rgba(60,48,30,.45)", "rgba(0,0,0,.45)"],
  /** Under what barely lies over the page, or close to it. */
  closeShadow: ["rgba(60,48,30,.14)", "rgba(0,0,0,.14)"],
  /** Around a picture. */
  pictureEdge: ["rgba(60,48,30,.10)", "rgba(0,0,0,.10)"],
  /** Over the page behind a question, and behind the menu or search on a wide screen. */
  dim: ["rgba(60,48,30,.34)", "rgba(0,0,0,.34)"],
  lightDim: ["rgba(60,48,30,.18)", "rgba(0,0,0,.24)"],
} satisfies Record<string, Pair>;

const paints: Record<Hue, Pair> = {
  terracotta: ["#C46A3F", "#D98459"],
  sage: ["#6F9461", "#8BB07D"],
  berry: ["#A8434A", "#CF7076"],
  slate: ["#5B6E88", "#879BB7"],
  ochre: ["#C9A25E", "#D9B677"],
  plum: ["#7A4769", "#B07BA1"],
  teal: ["#2F7A78", "#56A5A2"],
  moss: ["#696A2A", "#9C9D55"],
  today: ["#C4674A", "#DA8569"],
  calendar: ["#C08A3E", "#D5A45D"],
  inbox: ["#A39B8E", "#7D7466"],
  habits: ["#6F9461", "#8BB07D"],
};

const deeperMarks: Partial<Record<Hue, Pair>> = {
  ochre: ["#A67E33", "#D9B677"],
  inbox: ["#8C8477", "#958B7B"],
};

const pens: Record<Pen, Pair> = {
  blue: ["#2255AA", "#8DB2EE"],
  orange: ["#D6702C", "#EA9054"],
  green: ["#5A9A44", "#84BD6E"],
};

/** The colours of a hue: its own, those of thin lines in it, under a link there and behind one
 *  `clicked` that's open beside, and those of a panel that's about it, of a block of the calendar
 *  and of a painted part of a chart. */
export type HueColours = {
  own: string;
  mark: string;
  link: string;
  clicked: string;
  panel: string;
  open: string;
  panelEdge: string;
  block: string;
  blockEdge: string;
  /** A block of the calendar that's only to come. */
  toCome: string;
  part: string;
  partEdge: string;
  /** The shade inside a painted part. */
  partShade: string;
  /** The paper of a column, by how many levels it's inside its space, and the line around one that's
   *  inside it at all. */
  levels: readonly string[];
  levelEdge: string;
};

const levelShares = [0, 0.045, 0.07, 0.09];

/** The colours of the puzzle's two cats, which are the same in the dark. */
export const cats = {
  pupil: "#1F1D1A",
  glint: "#FFFFFF",
  shade: "#000000",
  black: {
    eye: "#A9D184",
    rim: "#1F1D1A",
    nose: "#6B615A",
    ear: "#8A5F58",
    line: "#8F857A",
    hair: "#A89E90",
  },
  orange: {
    fur: "#E9AE6B",
    dark: "#CE8742",
    soft: "#DB9A55",
    pale: "#FBE8CB",
    eye: "#F5871F",
    rim: "#6B3F18",
    nose: "#DB8A80",
    ear: "#E3A08C",
    line: "#6B3F18",
    hair: "#FFFAF0",
  },
} as const;

/** Every colour, in the light or in the dark. */
export type Colours = Record<keyof typeof paperAndInk, string> & {
  hues: Record<Hue, HueColours>;
  pens: Record<Pen, string>;
};

/** `share` of `over` mixed into `under`, both as `#RRGGBB`. */
export function mixed(under: string, over: string, share: number): string {
  const channel = (at: number) => {
    const [from, to] = [under, over].map((colour) => Number.parseInt(colour.slice(at, at + 2), 16));
    const value = Math.round((from ?? 0) * (1 - share) + (to ?? 0) * share);
    return value.toString(16).padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** The colours views are drawn in, in the dark or not. */
export function coloursIn(dark: boolean): Colours {
  const pick = ([light, inTheDark]: Pair) => (dark ? inTheDark : light);
  const plain = eachOf(paperAndInk, pick);
  const hues = eachOf(paints, (paint, hue) => {
    const own = pick(paint);
    const under = dark ? plain.desk : plain.paper;
    return {
      own,
      mark: pick(deeperMarks[hue] ?? paint),
      link: mixed(plain.paper, own, 0.85),
      clicked: mixed(plain.paper, own, 0.3),
      panel: mixed(under, own, dark ? 0.08 : 0.14),
      open: mixed(under, own, 0.28),
      panelEdge: mixed(under, own, dark ? 0.28 : 0.4),
      block: mixed(plain.card, own, 0.17),
      blockEdge: mixed(plain.card, own, 0.34),
      toCome: mixed(plain.card, own, 0.07),
      part: mixed(plain.paper, own, 0.46),
      partEdge: mixed(plain.paper, own, 0.7),
      partShade: mixed(plain.paper, own, 0.62),
      levels: levelShares.map((share) => mixed(plain.paper, own, share)),
      levelEdge: mixed(plain.edge, own, 0.24),
    };
  });
  return { ...plain, hues, pens: eachOf(pens, pick) };
}

/** The colour of a habit's piece in the quilt, richer the deeper it is, from 0 to 1, or pale for null
 *  beside a habit that stands out. */
export function quiltColour({ paper, hues }: Colours, hue: Hue, depth: number | null): string {
  const share = depth === null ? 0.17 : 0.42 + (0.5 * Math.round(depth * quiltSteps)) / quiltSteps;
  return mixed(paper, hues[hue].own, share);
}

const quiltSteps = 12;

/** The colour the watercolour of `hue` is mixed from, which is the same in the dark. */
export function pigmentOf(hue: Hue): string {
  return paints[hue][0];
}

function eachOf<Name extends string, From, To>(
  values: Record<Name, From>,
  change: (value: From, name: Name) => To,
): Record<Name, To> {
  const names = Object.keys(values) as Name[];
  return Object.fromEntries(names.map((name) => [name, change(values[name], name)])) as Record<
    Name,
    To
  >;
}
