import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useLayout } from "../design/styles";
import { colours } from "../design/tokens";
import { PageBar } from "../page/page-bar";
import { PageFitContext, type PageFitting } from "../page/page-fit";
import { PageToolsHolder } from "../page/page-tools";
import { deskMargin } from "../page/sheet-camera";
import { useOpenItem } from "../shell/layers";
import { useNotebook } from "./use-notebook";

/** The notebook of the space `spaceId` as a layer in front of the view, open at the first page of
 *  the note `noteId`, as wide as the layer, right under its bar, which holds the page's tools,
 *  behind one picture on a phone: a sideways swipe turns its pages, and what's tapped on them
 *  opens on top of it. */
export function NotebookLayer({ spaceId, noteId }: { spaceId: string; noteId: string }) {
  const { wide } = useLayout();
  return (
    <PageToolsHolder inTitle={false} compact={!wide}>
      <NotebookInLayer spaceId={spaceId} noteId={noteId} />
    </PageToolsHolder>
  );
}

function NotebookInLayer({ spaceId, noteId }: { spaceId: string; noteId: string }) {
  const notebook = useNotebook(spaceId, {
    openNoteId: noteId,
    swipes: true,
    onOpenItem: useOpenItem(),
  });
  const { margin } = useLayout();
  const fitting = useMemo<PageFitting>(() => ({ fit: "width" }), []);
  return (
    <View style={styles.fill}>
      <View style={[styles.bar, { paddingHorizontal: margin }]}>
        <PageBar kind="notebook" />
      </View>
      <View style={styles.desk}>
        <PageFitContext value={fitting}>{notebook.page}</PageFitContext>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { zIndex: 1, backgroundColor: colours.page },
  desk: { flex: 1, marginHorizontal: -deskMargin, marginTop: -deskMargin },
});
