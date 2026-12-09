import type { TextBlock, TextGroup } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { useEffect, useMemo, useRef } from "react";
import { Skia } from "react-native-skia";
import { useTextFonts } from "./text-fonts";
import { blocksIn, groupsOn } from "./text-groups";
import { disposeGroup, hasEmoji, type LaidOutGroup, layOutGroup } from "./text-layout";

/** The text groups on a page, or on the pages a page shows together, such as a week's with its
 *  days', bottom first, laid out once the fonts their text needs have loaded, each laid out again
 *  as it changes. What a group's layout drew is let go a moment after it's replaced, or after the
 *  page is no longer drawn, once Skia has drawn its last frame with it. */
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
