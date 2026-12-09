import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button, CaptureButton } from "../design/buttons";
import { text, useLayout } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { backCoverEdge, nextPageEdge, phonePageInset } from "../page/beside-list";
import { BackCover, BringListBack, TurningEdge } from "../page/page-bar";
import { type FittedPage, PageFitContext, type PageFitting } from "../page/page-fit";
import { PageToolsHolder } from "../page/page-tools";
import { deskMargin } from "../page/sheet-camera";
import { InCaptureCorner } from "../shell/capture-place";
import { Arrows, TitleRow } from "../shell/title-row";
import { NoteMenu } from "./note-menu";
import type { Notebook } from "./use-notebook";

const nextPageEdgeOnPhone = sizes.nextPage.edge.phone;

/** A space's `notebook` on a phone, laid over its list: its title row, which holds the page's
 *  tools, the page as wide as the screen, which a swipe turns, with the next page's edge or the
 *  back cover at its right; where the page is under it; and New note in the corner. */
export function NotebookOnPhone({ notebook }: { notebook: Notebook }) {
  const layout = useLayout();
  const [fitted, setFitted] = useState<FittedPage | null>(null);
  const [edgeHeight, setEdgeHeight] = useState(0);
  const fitting = useMemo<PageFitting>(() => ({ fit: "width", onFitted: setFitted }), []);
  const size = notebook.size;
  const scale = fitted && size && size.width > 0 ? fitted.width / size.width : 0;
  const edge =
    fitted && size
      ? {
          top: Math.max(0, edgeHeight - fitted.deskHeight + fitted.top),
          height: size.height * scale,
        }
      : null;

  return (
    <PageToolsHolder inTitle compact>
      <View style={styles.fill}>
        <TitleRow title={notebook.name} subtitle="Notebook">
          <Arrows unit="page" {...notebook.turning} />
          {notebook.writable ? <NoteMenu notebook={notebook} withAddPage /> : null}
        </TitleRow>
        <View style={styles.pages}>
          <View style={[styles.fill, size ? styles.desk : null]}>
            <PageFitContext value={fitting}>{notebook.page}</PageFitContext>
          </View>
          {size ? (
            <View
              style={[styles.edge, { width: nextPageEdge(layout) }]}
              onLayout={({ nativeEvent }) => setEdgeHeight(nativeEvent.layout.height)}
            >
              {edge ? (
                <View style={[styles.nextPage, edge]}>
                  {notebook.onTurn ? (
                    <TurningEdge
                      kind="notebook"
                      top={0}
                      next={notebook.next}
                      scale={scale}
                      button={false}
                      onTurn={notebook.onTurn}
                    />
                  ) : notebook.cover ? (
                    <BackCover colour={notebook.cover} top={0} width={backCoverEdge(layout)} />
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
        {notebook.where ? (
          <Text style={styles.where}>
            {notebook.turning.canGoBack || notebook.turning.canGoOn
              ? `${notebook.where} · swipe to turn`
              : notebook.where}
          </Text>
        ) : null}
        {notebook.writable ? <NewNote notebook={notebook} /> : null}
      </View>
    </PageToolsHolder>
  );
}

/** The title row of a space's `notebook` once its page has spread from beside the list: the
 *  button that brings the list back, the space's name over Notebook, where the page is, the arrows
 *  that turn it, Add page and the note's menu. */
export function SpreadNotebookTitle({ notebook }: { notebook: Notebook }) {
  return (
    <TitleRow title={notebook.name} subtitle="Notebook" before={<BringListBack kind="notebook" />}>
      {notebook.where ? <Text style={text.subtitle}>{notebook.where}</Text> : null}
      <Arrows unit="page" {...notebook.turning} />
      {notebook.writable ? (
        <>
          <Button
            title="Add page"
            small
            picture="addPage"
            disabled={!notebook.shown}
            onPress={notebook.addPage}
          />
          <NoteMenu notebook={notebook} />
        </>
      ) : null}
    </TitleRow>
  );
}

/** New note, in the corner of the view that holds it in the capture button's place, which turns
 *  the `notebook` to its fresh page. */
export function NewNote({ notebook }: { notebook: Notebook }) {
  return (
    <InCaptureCorner>
      <CaptureButton label="New note" onPress={notebook.newNote} />
    </InCaptureCorner>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pages: { flex: 1, flexDirection: "row" },
  desk: { marginLeft: phonePageInset - deskMargin, marginRight: -deskMargin },
  edge: { overflow: "hidden" },
  nextPage: { position: "absolute", left: 0, right: 0 },
  where: {
    ...text.detail,
    textAlign: "center",
    marginLeft: phonePageInset,
    marginRight: nextPageEdgeOnPhone,
    marginBottom: spacing.small,
  },
});
