/** Where something written in a field lies, in the field's points. */
export type Bounds = { left: number; top: number; right: number; bottom: number };

/** A stroke the Pencil wrote in a field. */
export type WrittenStroke = Bounds & { id: string };

/** A word the Pencil wrote in a field: its strokes, and where they lie together. */
export type WrittenWord = Bounds & { strokeIds: readonly string[] };

/** How long the Pencil rests after lifting, in milliseconds, before the word it wrote last is
 *  read, when no stroke follows it. */
export const wordRest = 800;

const tapReach = 6;
const letterGap = 0.5;
const shortestWord = 24;

/** Adds `stroke` to the word being written, `open`. It joins the word when it lies within half the
 *  word's height of it, 12 points at least, after it or over it as a dot or a cross does; otherwise
 *  it starts a new word, which finishes `open`. */
export function addToWord(
  open: WrittenWord | null,
  stroke: WrittenStroke,
): { open: WrittenWord; finished: WrittenWord | null } {
  const { id, ...bounds } = stroke;
  if (open && joins(open, stroke)) {
    return {
      open: { ...around(open, bounds), strokeIds: [...open.strokeIds, id] },
      finished: null,
    };
  }
  return { open: { ...bounds, strokeIds: [id] }, finished: open };
}

function joins(word: WrittenWord, stroke: Bounds): boolean {
  const height = Math.max(word.bottom - word.top, shortestWord);
  const gap = letterGap * height;
  const across = stroke.left <= word.right + gap && stroke.right >= word.left - gap;
  const along = stroke.top <= word.bottom + height / 2 && stroke.bottom >= word.top - height / 2;
  return across && along;
}

function around(word: Bounds, stroke: Bounds): Bounds {
  return {
    left: Math.min(word.left, stroke.left),
    top: Math.min(word.top, stroke.top),
    right: Math.max(word.right, stroke.right),
    bottom: Math.max(word.bottom, stroke.bottom),
  };
}

/** Whether a stroke is only a tap of the Pencil, no wider or taller than a dot of its ink. */
export function isTap(stroke: Bounds): boolean {
  return stroke.right - stroke.left <= tapReach && stroke.bottom - stroke.top <= tapReach;
}

/** What the recognizer read in a word, as it's typed, or null when it read nothing there. */
export function wordRead(text: string | null): string | null {
  const read = text?.replace(/\s+/g, " ").trim() ?? "";
  return read === "" ? null : read;
}

/** `typed` with `word` typed after it, and a space between them when `spaced` and `typed` doesn't
 *  already end in one. A field for an email address or a number isn't `spaced`. */
export function typeAfter(typed: string, word: string, spaced: boolean): string {
  const space = spaced && typed !== "" && !/\s$/.test(typed) ? " " : "";
  return typed + space + word;
}
