import { onOneLine } from "@foyer/shared";
import type { Page } from "./pages";

/** A stretch of a page that the model reads as one, from a line on, or its title, without one. */
export type Piece = { lineId: string; title: string; words: string };

const longestPiece = 900;

/** The pieces of what a page says: its title, under the name of what it's in, and its lines, under
 *  its title, with a new piece at each heading and once one is long. The words in each picture are
 *  pieces of their own. */
export function piecesOf(page: Page): Piece[] {
  const pieces: Piece[] = [];
  if (page.title.trim() !== "") {
    pieces.push({ lineId: "", title: page.inside, words: page.title });
  }
  let words: string[] = [];
  let length = 0;
  for (const line of page.lines) {
    if (line.words.trim() === "") continue;
    for (const [index, part] of partsOf(line.words).entries()) {
      if (words.length === 0 || (line.isHeading && index === 0) || length > longestPiece) {
        words = [];
        length = 0;
        pieces.push({ lineId: line.id, title: page.title, words: "" });
      }
      words.push(part);
      length += part.length;
      const last = pieces.at(-1);
      if (last) last.words = words.join("\n");
    }
  }
  for (const { id: lineId, inPicture } of page.lines) {
    for (const words of partsOf(onOneLine(inPicture)))
      pieces.push({ lineId, title: page.title, words });
  }
  return pieces;
}

function partsOf(words: string): string[] {
  const parts: string[] = [];
  let rest = words;
  while (rest.length > longestPiece) {
    const gap = rest.lastIndexOf(" ", longestPiece);
    const end = gap > 0 ? gap : longestPiece;
    parts.push(rest.slice(0, end));
    rest = rest.slice(end).trimStart();
  }
  return rest === "" ? parts : [...parts, rest];
}
