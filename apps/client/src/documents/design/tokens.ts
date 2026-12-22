/** The colours the new app is drawn in. */
export const colours = {
  /** Every document. */
  paper: "#FBF8F1",
  /** Titles, items and main buttons. */
  ink: "#1F1D1A",
  /** Longer text. */
  strong: "#3D3830",
  /** What needs someone's attention. */
  red: "#B0302A",
};

/** The spaces between things. */
export const spacing = {
  /** Between a page's edge and what's on it. */
  page: 20,
  /** Between two things one under the other. */
  between: 12,
};

/** The sizes of things people touch. */
export const sizes = {
  /** The smallest thing anyone can touch. */
  touch: 44,
};

/** How the new app's words are set. */
export const text = {
  /** The title of a page. */
  title: { fontSize: 38, lineHeight: 42, fontWeight: "700", color: colours.ink },
  /** Longer text. */
  text: { fontSize: 16, lineHeight: 26, color: colours.strong },
  /** What a button says, in the colour of the paper around it. */
  button: { fontSize: 16, lineHeight: 22, fontWeight: "600", color: colours.paper },
} as const;

/** How round corners are. */
export const radii = {
  /** Buttons, which are fully round. */
  button: 24,
};
