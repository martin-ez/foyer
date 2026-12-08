import { itemPageId, pageSizeFor } from "@foyer/shared";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Canvas, Skia } from "react-native-skia";
import { sizes } from "../design/tokens";
import { useFollowInk } from "../ink/page-ink";
import { notebookRuling } from "../page/notebook-ruling";
import { PageInSmall } from "../page/page-in-small";
import { useHousehold } from "../shell/household";
import { useLaidOutText } from "../text/laid-out-text";

/** A note's first page in small, `width` points wide and cut `height` points down, as its sticker
 *  shows it. It pulls the page's ink while shown: until it arrives, and offline before it ever
 *  has, the page shows without it. Screen readers skip it. */
export function NoteInSmall({
  noteId,
  width,
  height,
}: {
  noteId: string;
  width: number;
  height: number;
}) {
  const { state, sync } = useHousehold();
  const pageId = itemPageId(noteId);
  useFollowInk(pageId, sync, false);
  const made = state.pages.get(pageId);
  const pageWidth = made?.width ?? pageSizeFor("item").width;
  const pageHeight = made?.height ?? pageSizeFor("item").height;
  const guides = sync.guidesOf(pageId);
  const size = useMemo(() => ({ width: pageWidth, height: pageHeight }), [pageWidth, pageHeight]);
  const ruling = useMemo(() => notebookRuling(guides, size), [guides, size]);
  const text = useLaidOutText(pageId, state.textGroups, state.textBlocks);
  const strokes = useMemo(
    () => [...state.strokes.values()].filter((stroke) => stroke.pageId === pageId),
    [state.strokes, pageId],
  );
  const drawing = useMemo(
    () => (
      <PageInSmall
        skia={Skia}
        size={size}
        ruling={ruling}
        text={text}
        strokes={strokes}
        width={width}
        widen={sizes.sticker.slip.ink}
      />
    ),
    [size, ruling, text, strokes, width],
  );
  return (
    <View aria-hidden style={[styles.page, { width, height }]}>
      <Canvas style={{ width, height }}>{drawing}</Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { pointerEvents: "none" },
});
