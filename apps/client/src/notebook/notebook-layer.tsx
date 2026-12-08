import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useLayout } from "../design/styles";
import { PageFitContext, type PageFitting } from "../page/page-fit";
import { deskMargin } from "../page/sheet-camera";
import { BarInsetContext } from "../shell/bars";
import { useOpenItem } from "../shell/layers";
import { useNotebook } from "./use-notebook";

/** The notebook of the space `spaceId` as a layer in front of the view, open at the first page of
 *  the note `noteId`, as wide as the layer: a sideways swipe turns its pages, and what's tapped on
 *  them opens on top of it. */
export function NotebookLayer({ spaceId, noteId }: { spaceId: string; noteId: string }) {
  const notebook = useNotebook(spaceId, {
    openNoteId: noteId,
    swipes: true,
    onOpenItem: useOpenItem(),
  });
  const { margin } = useLayout();
  const fitting = useMemo<PageFitting>(() => ({ fit: "width" }), []);
  return (
    <View style={styles.desk}>
      <BarInsetContext value={deskMargin + margin}>
        <PageFitContext value={fitting}>{notebook.page}</PageFitContext>
      </BarInsetContext>
    </View>
  );
}

const styles = StyleSheet.create({
  desk: { flex: 1, marginHorizontal: -deskMargin },
});
