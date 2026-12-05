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
} as const;

/** The families Foyer's text is set in: IBM Plex Sans Condensed for what Foyer prints, such as
 *  dates, labels and headings, and IBM Plex Sans for what people type. Handwriting is the Pencil's
 *  own ink. */
export const families = {
  printed: "IBM Plex Sans Condensed",
  typed: "IBM Plex Sans",
} as const;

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

/** Sizes in points: touch targets, where the phone's layout ends, and each device's side margins
 *  and titles. */
export const sizes = {
  touchTarget: 44,
  wideFrom: 700,
  margin: { phone: 20, iPad: 26, desktop: 32 },
  title: { phone: 32, wide: 36 },
} as const;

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
