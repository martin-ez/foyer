import { sending, sizes, spacing } from "../design/tokens";
import type { Box } from "../page/beside-list";
import type { Size } from "../page/sheet-camera";
import type { Point } from "../tasks/row-gestures";

const sticker = sizes.captureSheet.sent;
const stickerTick = sizes.sticker.oneLine.tick;
const rowTick = sizes.row.tick;

/** The gap between a sent sticker's tick and its words, a row's, so that its words land on the
 *  row's. */
export const stickerGap = spacing.medium;

/** How far a sent sticker's words start in from its left edge: its round end, holding its tick,
 *  then its gap. */
export const stickerWordsIn = (sticker.height + stickerTick) / 2 + stickerGap;

/** Where a sticker sent off the capture's line lies, by its top-left corner, so that its words
 *  start where the line's `words` did, in the middle of the line's height. */
export function stickerOverLine(words: Box): Point {
  return {
    x: words.left - stickerWordsIn,
    y: words.top + words.height / 2 - sticker.height / 2,
  };
}

/** Where a sent sticker lands over a list's `row`, by its top-left corner, with its tick over the
 *  row's. */
export function stickerOverRow(row: Box): Point {
  return {
    x: row.left + rowTick / 2 - sticker.height / 2,
    y: row.top + spacing.small + rowTick / 2 - sticker.height / 2,
  };
}

/** Where a sent sticker of `size` lies, by its top-left corner, with its middle on the `chip`'s. */
export function stickerIntoChip(chip: Box, size: Size): Point {
  return {
    x: chip.left + chip.width / 2 - size.width / 2,
    y: chip.top + chip.height / 2 - size.height / 2,
  };
}

/** Whether a `row` laid out in the window can be seen: wholly inside the `frame` and clear of the
 *  capture's `sheet`, when there is one. */
export function inSight(row: Box, frame: Box, sheet: Box | null): boolean {
  if (row.height <= 0 || row.width <= 0) return false;
  const inside =
    row.top >= frame.top &&
    row.top + row.height <= frame.top + frame.height &&
    row.left >= frame.left &&
    row.left + row.width <= frame.left + frame.width;
  return inside && (sheet === null || !overlapping(row, sheet));
}

function overlapping(a: Box, b: Box): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

/** Whether a task added at `now`, in milliseconds, follows the one added `last` quickly enough to
 *  land quieter, dropping into place with no flight. */
export function addedQuickly(now: number, last: number | null): boolean {
  return last !== null && now - last >= 0 && now - last < sending.quickly;
}

/** The lines of what was pasted that have words, each trimmed. */
export function pastedLines(pasted: string): string[] {
  return pasted
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** Where `now` differs from the line's text as it `was`: what stayed `before` and `after` it, and
 *  what was put `between`, such as by pasting. */
export function changedBetween(
  was: string,
  now: string,
): { before: string; between: string; after: string } {
  let start = 0;
  while (start < was.length && start < now.length && was[start] === now[start]) start++;
  let end = 0;
  while (
    end < was.length - start &&
    end < now.length - start &&
    was[was.length - 1 - end] === now[now.length - 1 - end]
  ) {
    end++;
  }
  return {
    before: now.slice(0, start),
    between: now.slice(start, now.length - end),
    after: now.slice(now.length - end),
  };
}

/** Several pasted lines as one, joined by spaces. */
export function asOneLine(lines: readonly string[]): string {
  return lines.join(" ");
}

/** What the question about several pasted lines says it would add: up to three of them, then how
 *  many more. */
export function listedLines(lines: readonly string[]): string {
  const quoted = lines.slice(0, 3).map((line) => `“${line}”`);
  const more = lines.length - quoted.length;
  if (more > 0) return `${quoted.join(", ")} and ${more} more`;
  if (quoted.length < 2) return quoted.join("");
  return `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}`;
}
