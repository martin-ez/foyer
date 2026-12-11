import type { Line } from "../design/strokes";
import { struckLine } from "../design/tokens";

/** Where a line of text lies within its text, in points from the text's top-left corner. */
export type TextLine = { x: number; y: number; width: number; height: number };

/** A box on the screen, in its pixels, as the browser gives an element's or a range's. */
export type ScreenBox = { left: number; top: number; right: number; bottom: number };

/** The lines drawn through a ticked task's title, one through each of its lines, in order: from
 *  `struckLine.beyond` before its start, `struckLine.rise` under its middle, to as far past its
 *  end, through its middle. Lines with nothing on them get none. */
export function linesThrough(lines: readonly TextLine[]): Line[] {
  const { beyond, rise } = struckLine;
  return lines
    .filter(({ width }) => width > 0)
    .map(({ x, y, width, height }) => {
      const middle = y + height / 2;
      return [x - beyond, middle + rise, x + width + beyond, middle];
    });
}

/** The lines of a text, top first, from the boxes the browser gives for its words on the screen:
 *  boxes sharing a height join into one line, cut off at the text's own box, `text`, and given in
 *  the text's points, the screen's pixels divided by `scale`, as the page's zoom grows them. */
export function linesOfBoxes(
  boxes: readonly ScreenBox[],
  text: ScreenBox,
  scale: number,
): TextLine[] {
  const rows: ScreenBox[] = [];
  for (const box of boxes) {
    const left = Math.max(box.left, text.left);
    const right = Math.min(box.right, text.right);
    if (right <= left || box.bottom <= box.top) continue;
    const row = rows.find((was) => sharesLine(was, box));
    if (row) {
      row.left = Math.min(row.left, left);
      row.right = Math.max(row.right, right);
      row.top = Math.min(row.top, box.top);
      row.bottom = Math.max(row.bottom, box.bottom);
    } else {
      rows.push({ left, right, top: box.top, bottom: box.bottom });
    }
  }
  return rows
    .sort((a, b) => a.top - b.top)
    .map(({ left, top, right, bottom }) => ({
      x: (left - text.left) / scale,
      y: (top - text.top) / scale,
      width: (right - left) / scale,
      height: (bottom - top) / scale,
    }));
}

function sharesLine(a: ScreenBox, b: ScreenBox): boolean {
  const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return overlap > Math.min(a.bottom - a.top, b.bottom - b.top) / 2;
}
