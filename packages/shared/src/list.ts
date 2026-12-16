import { readBlockMarkdown, textBlockLimit, textOrderProblem, writeBlockMarkdown } from "./text";

/** Why a line of a space's list can't hold this Markdown, as a sentence, or null if it can: as a
 *  text block, one line of at most `textBlockLimit` characters, holding only what
 *  `writeBlockMarkdown` writes, so a line and a block share one format. */
export function listLineProblem(markdown: string): string | null {
  if (Array.from(markdown).length > textBlockLimit) {
    return "A line can't be longer than 10,000 characters.";
  }
  if (/[\n\r]/.test(markdown)) return "A line's text can't hold line breaks.";
  if (writeBlockMarkdown(readBlockMarkdown(markdown)) !== markdown) {
    return "A line's Markdown can only hold its type, bold and italic, with anything else escaped.";
  }
  return null;
}

/** Why this can't be a list line's position, as a sentence, or null if it can: as an item's, made
 *  of 0-9, A-Z and a-z, never ending in 0, and at most 1,000 characters. */
export function listLinePositionProblem(position: string): string | null {
  if (textOrderProblem(position) === null) return null;
  return "A line's position must be made of 0-9, A-Z and a-z, not end in 0, and be at most 1,000 characters.";
}
