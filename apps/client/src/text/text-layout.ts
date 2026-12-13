import { type Box, readBlockMarkdown } from "@foyer/shared";
import type { TextBlock, TextGroup } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import {
  FontSlant,
  FontWeight,
  type SkColor,
  type Skia,
  type SkParagraph,
  type SkTextStyle,
  type SkTypefaceFontProvider,
} from "react-native-skia";
import { blockLooks, families, pageText } from "../design/tokens";
import { describeText, listMarkers } from "./text-groups";
import { estimateTextHeight } from "./text-height";

/** A block laid out in its group: its top, from the group's top, its height, how far its text is
 *  from the group's left, and how wide it is, all in points, with its paragraph and its marker's. */
export type LaidOutBlock = {
  id: string;
  top: number;
  height: number;
  left: number;
  width: number;
  paragraph: SkParagraph;
  marker: SkParagraph | null;
  markerLeft: number;
};

/** A text group laid out on its page, in points: its blocks, how tall they make it, and its text as
 *  a screen reader reads it. */
export type LaidOutGroup = {
  group: TextGroup;
  height: number;
  blocks: LaidOutBlock[];
  text: string;
};

/** A laid-out group where a page shows it, within `box`, whose top-left corner is its page's and
 *  whose edges cut it off: the whole page for the page's own groups, or a box showing another
 *  page, such as a day's column on its week. */
export type ShownGroup = LaidOutGroup & { box: Box };

/** Lays a group's blocks out in page points, the same on every device, at every zoom: each block
 *  wraps within the group's width, less a list item's indent and marker. */
export function layOutGroup(
  skia: typeof Skia,
  fonts: SkTypefaceFontProvider,
  group: TextGroup,
  blocks: readonly TextBlock[],
): LaidOutGroup {
  const contents = blocks.map(({ markdown }) => readBlockMarkdown(markdown));
  const markers = listMarkers(contents);
  const colour = skia.Color(pageText.colour);
  let bottom = 0;
  const laidOut = contents.map((content, index): LaidOutBlock => {
    const look = blockLooks[content.kind];
    const top = index === 0 ? 0 : bottom + pageText.blockGap + look.above;
    const indent = markers[index] === null ? 0 : content.indent * pageText.indentStep;
    const left = markers[index] === null ? 0 : indent + pageText.markerWidth;
    const width = Math.max(group.width - left, 1);
    const base = styleOf(colour, look.size, look.bold, false);
    const builder = skia.ParagraphBuilder.Make({ textStyle: base }, fonts);
    for (const run of content.runs) {
      builder.pushStyle(styleOf(colour, look.size, look.bold || run.bold, run.italic));
      builder.addText(run.text);
      builder.pop();
    }
    if (content.runs.length === 0) builder.addText(" ");
    const paragraph = builder.build();
    paragraph.layout(width);
    const height = paragraph.getHeight();
    const marker = markers[index] ?? null;
    const markerParagraph =
      marker === null
        ? null
        : skia.ParagraphBuilder.Make({ textStyle: base }, fonts).addText(marker).build();
    markerParagraph?.layout(pageText.markerWidth);
    bottom = top + height;
    const id = blocks[index]?.id ?? "";
    return { id, top, height, left, width, paragraph, marker: markerParagraph, markerLeft: indent };
  });
  return { group, height: bottom, blocks: laidOut, text: describeText(blocks) };
}

/** How tall a group's text is on its page, in points: laid out in `fonts`, as pages draw it, or
 *  estimated without them while they haven't loaded (null). */
export function measureText(
  skia: typeof Skia,
  fonts: SkTypefaceFontProvider | null,
  group: TextGroup,
  blocks: readonly TextBlock[],
): number {
  if (!fonts) return estimateTextHeight(group, blocks);
  const known = measured.get(group);
  if (known?.fonts === fonts && sameBlocks(known.blocks, blocks)) return known.height;
  const laidOut = layOutGroup(skia, fonts, group, blocks);
  disposeGroup(laidOut);
  measured.set(group, { fonts, blocks, height: laidOut.height });
  return laidOut.height;
}

const measured = new WeakMap<
  TextGroup,
  { fonts: SkTypefaceFontProvider; blocks: readonly TextBlock[]; height: number }
>();

function sameBlocks(a: readonly TextBlock[], b: readonly TextBlock[]): boolean {
  return a.length === b.length && a.every((block, index) => block === b[index]);
}

/** Lets go of the paragraphs a laid-out group holds. */
export function disposeGroup({ blocks }: LaidOutGroup): void {
  for (const { paragraph, marker } of blocks) {
    paragraph.dispose();
    marker?.dispose();
  }
}

/** Whether text holds an emoji, which needs the emoji font. */
export function hasEmoji(text: string): boolean {
  return /\p{Extended_Pictographic}/u.test(text);
}

function styleOf(colour: SkColor, size: number, bold: boolean, italic: boolean): SkTextStyle {
  return {
    color: colour,
    fontFamilies: [families.typed, pageText.emojiFamily],
    fontSize: size,
    heightMultiplier: pageText.lineHeight,
    fontStyle: {
      weight: bold ? FontWeight.Bold : FontWeight.Normal,
      slant: italic ? FontSlant.Italic : FontSlant.Upright,
    },
  };
}
