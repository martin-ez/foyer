import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  type PageSize,
  pageMargin,
  plainTextOf,
  readBlockMarkdown,
  type TextBlockContent,
} from "@foyer/shared";
import type { TextBlock, TextGroup } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { notebookPrint } from "../design/tokens";
import { type PageInBox, pageAt } from "../page/page-in-box";
import type { Point } from "../page/sheet-camera";

/** A group's blocks, in their order, with equal orders settled by id. */
export function blocksIn(groupId: string, blocks: ReadonlyMap<string, TextBlock>): TextBlock[] {
  return [...blocks.values()]
    .filter((block) => block.groupId === groupId)
    .sort((a, b) => compare(a.order, b.order) || compare(a.id, b.id));
}

/** The text groups on a page, or on the pages a page shows together, such as a week's with its
 *  days', bottom first: in the order they were made or last moved, with equal times settled by
 *  id. */
export function groupsOn(
  pageIds: string | readonly string[],
  groups: ReadonlyMap<string, TextGroup>,
): TextGroup[] {
  const on = new Set(typeof pageIds === "string" ? [pageIds] : pageIds);
  const placedAt = ({ placedAt }: TextGroup) => (placedAt ? timestampMs(placedAt) : 0);
  return [...groups.values()]
    .filter((group) => on.has(group.pageId))
    .sort((a, b) => placedAt(a) - placedAt(b) || compare(a.id, b.id));
}

/** What marks each block of a group as a list item: "•" for a bulleted one, its number for a
 *  numbered one, counted along the items at its level since the list began, or null. */
export function listMarkers(blocks: readonly TextBlockContent[]): (string | null)[] {
  return blocks.map((block, index) => {
    if (block.kind === "bulleted") return "•";
    if (block.kind !== "numbered") return null;
    let number = 1;
    for (let before = index - 1; before >= 0; before -= 1) {
      const earlier = blocks[before];
      if (!earlier || (earlier.kind !== "bulleted" && earlier.kind !== "numbered")) break;
      if (earlier.indent > block.indent) continue;
      if (earlier.indent < block.indent || earlier.kind !== "numbered") break;
      number += 1;
    }
    return `${number}.`;
  });
}

/** A group's text as a screen reader reads it: its blocks, one a line, list items with their
 *  markers. */
export function describeText(blocks: readonly TextBlock[]): string {
  const contents = blocks.map(({ markdown }) => readBlockMarkdown(markdown));
  const markers = listMarkers(contents);
  return contents
    .map((content, index) => {
      const marker = markers[index];
      const text = plainTextOf(content.runs);
      return marker ? `${marker} ${text}` : text;
    })
    .join("\n");
}

/** The widest a new text group is, in points. */
export const newGroupWidth = 320;

/** The narrowest a text group can be made, in points. */
export const narrowestGroup = 48;

/** Where a new text group goes when someone taps a page to put it there, and how wide it is: at the
 *  tap, moved left if it would run off the page's right margin, as wide as fits up to
 *  `newGroupWidth`. */
export function newGroupSpot(tap: Point, page: PageSize): { at: Point; width: number } {
  const width = Math.max(Math.min(newGroupWidth, page.width - 2 * pageMargin), 1);
  const x = Math.max(0, Math.min(tap.x, page.width - pageMargin - width));
  const y = Math.max(0, Math.min(tap.y, page.height));
  return { at: { x, y }, width };
}

/** Where a new text group goes on a page whose text sits on its guides, such as an item's page,
 *  when someone taps it to put it there, and how wide it is: at the left margin, with its top on
 *  the row the tap is in, from the guides' first row to their last, and running to the right
 *  margin. */
export function newGroupOnGuides(tap: Point, page: PageSize): { at: Point; width: number } {
  const { top, sides, bottom, apart } = notebookPrint.guides;
  const rows = Math.max(Math.floor((page.height - bottom - top) / apart + leeway), 1);
  const row = Math.floor((tap.y - top) / apart + leeway);
  const y = top + Math.min(Math.max(row, 0), rows - 1) * apart;
  return { at: { x: sides, y }, width: Math.max(page.width - 2 * sides, 1) };
}

/** Where new text goes when someone taps a page to put it there: on the page of a box the tap is
 *  within, such as a day's column on its week, at the same spot of that page and fitted within
 *  the box, or else on the page itself, as `newGroupSpot` puts it, or `newGroupOnGuides` when its
 *  text sits `onGuides`. */
export function newTextSpot(
  pageId: string,
  page: PageSize,
  inBoxes: readonly PageInBox[],
  tap: Point,
  onGuides = false,
): { pageId: string; at: Point; width: number } {
  const inBox = pageAt(inBoxes, tap);
  if (!inBox) return { pageId, ...(onGuides ? newGroupOnGuides : newGroupSpot)(tap, page) };
  return { pageId: inBox.page.pageId, ...newGroupSpot(inBox.at, inBox.page.box) };
}

/** What shows of a group's page where it's shown, from the page's top-left corner: the whole page,
 *  or the box of another page that shows it, such as a day's column on its week. */
export type ShownPart = { width: number; height: number };

/** Whether any of a group shows within what shows of its page. */
export function showsWithin(group: TextGroup, part: ShownPart): boolean {
  return group.x < part.width && group.y < part.height;
}

/** Where a group dragged by some distance goes, in its page's points: kept within what shows of
 *  its page, its left edge never further than leaves its width showing, and its top at least a
 *  line above the bottom. On a page whose text sits `onGuides`, it lands with its top on the
 *  nearest of the page's rows and its left edge on the nearest column. */
export function groupMovedTo(
  group: TextGroup,
  by: Point,
  part: ShownPart,
  onGuides = false,
): Point {
  const right = part.width - Math.min(group.width, part.width);
  const bottom = part.height - 12;
  const x = Math.max(0, Math.min(group.x + by.x, right));
  const y = Math.max(0, Math.min(group.y + by.y, bottom));
  if (!onGuides) return { x, y };
  const { top, sides } = notebookPrint.guides;
  return { x: nearestGuide(x, sides, 0, right), y: nearestGuide(y, top, 0, bottom) };
}

/** The widest a group can be made where it's shown: to the right edge of what shows of its page,
 *  or to its right margin on a page whose text sits `onGuides`, or as wide as it already is, if it
 *  runs past it. */
export function widestGroup(group: TextGroup, part: ShownPart, onGuides = false): number {
  const right = onGuides ? part.width - notebookPrint.guides.sides : part.width;
  return Math.max(group.width, right - group.x);
}

/** How wide a group is made when someone widens or narrows it to a width: no narrower than
 *  `narrowestGroup`, and no wider than `widestGroup`. On a page whose text sits `onGuides`, its
 *  right edge goes to the nearest column, a whole number of squares from the left margin, or to
 *  the right margin, and never past it. */
export function groupWidthWithin(
  group: TextGroup,
  width: number,
  part: ShownPart,
  onGuides = false,
): number {
  const fitted = Math.max(narrowestGroup, Math.min(width, widestGroup(group, part, onGuides)));
  const margin = part.width - notebookPrint.guides.sides;
  const least = group.x + narrowestGroup;
  if (!onGuides || least > margin) return fitted;
  const right = group.x + fitted;
  const column = nearestGuide(right, notebookPrint.guides.sides, least, margin);
  const edge = Math.abs(margin - right) < Math.abs(column - right) ? margin : column;
  return edge - group.x;
}

/** The guide nearest a place, among those `apart` from `first` and from `low` to `high`, or the
 *  place itself, kept within them, if no guide lies between them. */
function nearestGuide(at: number, first: number, low: number, high: number): number {
  const { apart } = notebookPrint.guides;
  const steps = (value: number) => (value - first) / apart;
  const lowest = Math.ceil(steps(low) - leeway);
  const highest = Math.floor(steps(high) + leeway);
  if (highest < lowest) return Math.max(low, Math.min(at, high));
  return first + Math.min(Math.max(Math.round(steps(at)), lowest), highest) * apart;
}

/** How far past a guide a place may lie, in steps, and still count as on it, for the sums of
 *  sizes such as A4's that points can't hold exactly. */
const leeway = 1e-6;

/** The group nearest below another on its page, whose top is lower, which joining appends to it,
 *  or null. */
export function groupBelow(group: TextGroup, groups: readonly TextGroup[]): TextGroup | null {
  const below = groups
    .filter(({ id, pageId, y }) => id !== group.id && pageId === group.pageId && y > group.y)
    .sort((a, b) => a.y - b.y || Math.abs(a.x - group.x) - Math.abs(b.x - group.x));
  return below[0] ?? null;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
