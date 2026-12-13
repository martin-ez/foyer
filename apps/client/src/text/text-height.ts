import { plainTextOf, readBlockMarkdown } from "@foyer/shared";
import type { TextBlock, TextGroup } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { blockLooks, pageText } from "../design/tokens";
import { listMarkers } from "./text-groups";

/** How tall a group's text is on its page, in points, with its blocks in their order. */
export type TextHeight = (group: TextGroup, blocks: readonly TextBlock[]) => number;

/** How tall a group's text is on its page, in points, estimated without its fonts from how many
 *  characters each block holds, as if each were wide, so that what goes below it clears it. */
export const estimateTextHeight: TextHeight = (group, blocks) => {
  const contents = blocks.map(({ markdown }) => readBlockMarkdown(markdown));
  const markers = listMarkers(contents);
  let bottom = 0;
  contents.forEach((content, index) => {
    const look = blockLooks[content.kind];
    const top = index === 0 ? 0 : bottom + pageText.blockGap + look.above;
    const left =
      markers[index] === null ? 0 : content.indent * pageText.indentStep + pageText.markerWidth;
    const width = Math.max(group.width - left, 1);
    const characters = Math.max(plainTextOf(content.runs).length, 1);
    const lines = Math.ceil((characters * look.size * wideCharacter) / width);
    bottom = top + lines * look.size * pageText.lineHeight;
  });
  return bottom;
};

/** How wide a character is taken to be, in ems: wider than most in the font typed text is in. */
const wideCharacter = 0.6;
