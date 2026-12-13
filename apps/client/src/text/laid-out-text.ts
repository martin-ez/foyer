import type { TextBlock, TextGroup } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { useEffect, useMemo, useRef } from "react";
import { Skia, type SkTypefaceFontProvider } from "react-native-skia";
import { loadedTextFonts, useTextFonts } from "./text-fonts";
import { blocksIn, groupsOn } from "./text-groups";
import { estimateTextHeight, type TextHeight } from "./text-height";
import { disposeGroup, hasEmoji, type LaidOutGroup, layOutGroup } from "./text-layout";

/** The text groups on a page, or on pages shown together, bottom first, laid out once their fonts
 *  have loaded, each again as it changes. What a layout drew is let go a moment after it's
 *  replaced or the page is no longer drawn, once Skia has drawn its last frame with it. */
export function useLaidOutText(
  pageIds: string | readonly string[],
  groups: ReadonlyMap<string, TextGroup>,
  blocks: ReadonlyMap<string, TextBlock>,
): LaidOutGroup[] {
  const pages = typeof pageIds === "string" ? pageIds : pageIds.join(" ");
  const onPages = groupsOn(pages.split(" "), groups);
  const needsEmoji = onPages.some(({ id }) =>
    blocksIn(id, blocks).some(({ markdown }) => hasEmoji(markdown)),
  );
  const fonts = useTextFonts(needsEmoji);
  const laidOut = useMemo(() => {
    if (!fonts) return [];
    return groupsOn(pages.split(" "), groups).map((group) =>
      layOutGroup(Skia, fonts, group, blocksIn(group.id, blocks)),
    );
  }, [fonts, pages, groups, blocks]);
  const drawn = useRef<LaidOutGroup[]>([]);
  const mounted = useRef(false);
  useEffect(() => {
    const before = drawn.current;
    drawn.current = laidOut;
    if (before === laidOut) return;
    setTimeout(() => {
      for (const group of before) disposeGroup(group);
    }, drawnPicturesLinger);
  }, [laidOut]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      setTimeout(() => {
        if (mounted.current) return;
        for (const group of drawn.current) disposeGroup(group);
        drawn.current = [];
      }, drawnPicturesLinger);
    };
  }, []);
  return laidOut;
}

const drawnPicturesLinger = 1000;

/** How tall a group's text is on its page, in points: as pages lay it out, once a page has loaded
 *  its fonts, or estimated until then. */
export const textHeightOf: TextHeight = (group, blocks) => {
  const fonts = loadedTextFonts(blocks.some(({ markdown }) => hasEmoji(markdown)));
  if (!fonts) return estimateTextHeight(group, blocks);
  const known = measured.get(group);
  if (known?.fonts === fonts && sameBlocks(known.blocks, blocks)) return known.height;
  const laidOut = layOutGroup(Skia, fonts, group, blocks);
  disposeGroup(laidOut);
  measured.set(group, { fonts, blocks, height: laidOut.height });
  return laidOut.height;
};

const measured = new WeakMap<
  TextGroup,
  { fonts: SkTypefaceFontProvider; blocks: readonly TextBlock[]; height: number }
>();

function sameBlocks(a: readonly TextBlock[], b: readonly TextBlock[]): boolean {
  return a.length === b.length && a.every((block, index) => block === b[index]);
}
