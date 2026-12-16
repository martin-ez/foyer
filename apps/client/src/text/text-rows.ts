import type { TextBlockKind } from "@foyer/shared";
import { blockLooks, pageText } from "../design/tokens";

/** How tall each line of a kind of block is on a page, in points: the rows it takes. */
export function lineHeightOf(kind: TextBlockKind): number {
  return blockLooks[kind].rows * pageText.row;
}

/** How far down a kind of block's words move on a page, in points, from where a line box of its
 *  height sets them, sharing its leading above and below, as CSS and Skia's half leading do, so
 *  that each line's baseline sits on its last row's guide. */
export function wordsDropOf(kind: TextBlockKind): number {
  const { size } = blockLooks[kind];
  const { ascent, descent } = pageText.face;
  const height = lineHeightOf(kind);
  const baseline = (height - (ascent + descent) * size) / 2 + ascent * size;
  return height - pageText.lift * size - baseline;
}
