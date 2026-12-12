import { limitItemTitle } from "@foyer/shared";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useMemo, useRef, useState } from "react";
import { Keyboard, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { Button } from "../design/buttons";
import { text, useLayout } from "../design/styles";
import { colours, notebookPrint, spacing, textStyle } from "../design/tokens";
import { deskHeightFor } from "../page/beside-list";
import { type OpenPage, sizeOf } from "../page/open-page";
import { PageFitContext, type PageFitting } from "../page/page-fit";
import { PageToolsHolder, usePageTools } from "../page/page-tools";
import { PageView } from "../page/page-view";
import { deskMargin } from "../page/sheet-camera";
import { useHousehold } from "../shell/household";
import { useCloseLayer, useLayerHandle, useOpenItem, useWhenLayerCloses } from "../shell/layers";
import { useToday } from "../shell/today";
import { useKeepPointer } from "../text/keep-pointer";
import { untitledNoteTitle, whereNoteLives } from "./notes";

/** A note just captured, on its own first page, as a layer covering a phone's view: a bar saying
 *  where it lives, with the page's tools and Done, over the page, whose title is a field. On the
 *  web the cursor waits in its body; on the iPad the Pencil writes on it straight away, and the
 *  keyboard comes only once the title is tapped. Done, or pulling it down, puts it away into its
 *  notebook, or back into the capture button while nothing has made it, so nothing is kept. */
export function CapturedNote({ spaceId, noteId }: { spaceId: string; noteId: string }) {
  const { wide } = useLayout();
  return (
    <PageToolsHolder inTitle={false} compact={!wide} finishesText>
      <NoteOnItsPage spaceId={spaceId} noteId={noteId} />
    </PageToolsHolder>
  );
}

const typesFirst = Platform.OS === "web";

const bodyStart = { x: notebookPrint.guides.sides, y: notebookPrint.guides.top };

function NoteOnItsPage({ spaceId, noteId }: { spaceId: string; noteId: string }) {
  const { state, sync } = useHousehold();
  const close = useCloseLayer();
  const openItem = useOpenItem();
  const today = useToday();
  const [draft, setDraft] = useState<string | null>(null);
  const typed = useRef<string | null>(null);
  const [asked, setAsked] = useState(1);
  const [width, setWidth] = useState(0);
  const fitting = useMemo<PageFitting>(() => ({ fit: "width" }), []);
  const note = state.items.get(noteId);
  const fresh = note === undefined && sync.freshNoteOf(noteId) !== undefined;
  const space = [...state.spaces, ...state.archivedSpaces].find(
    ({ id }) => id === (note?.spaceId ?? spaceId),
  );
  const title = draft ?? note?.title ?? "";

  const type = (now: string | null) => {
    typed.current = now;
    setDraft(now);
  };
  const keepTitle = () => {
    const kept = typed.current;
    if (kept === null) return;
    type(null);
    const was = sync.getState().items.get(noteId)?.title ?? "";
    if (kept.trim() !== was) sync.setTitle(noteId, kept);
  };
  useWhenLayerCloses(() => {
    keepTitle();
    Keyboard.dismiss();
    return sync.getState().items.has(noteId) ? "notebook" : "button";
  });

  if (!note && !fresh) {
    return (
      <View style={styles.gone}>
        <Text style={text.message}>This isn't here any more.</Text>
        <Button title="Close" onPress={close} />
      </View>
    );
  }
  const where = whereNoteLives(
    space?.kind === SpaceKind.INBOX ? "Inbox" : (space?.name ?? "Inbox"),
    note,
    today,
  );
  const page: OpenPage = {
    kind: "item",
    itemId: noteId,
    number: 1,
    ...(fresh ? { title: untitledNoteTitle(today) } : null),
  };
  const deskHeight = deskHeightFor(sizeOf(page, state.pages), width) - deskMargin;

  return (
    <View style={styles.fill} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      <NoteBar where={where} />
      <View style={[styles.desk, { height: Math.max(0, deskHeight) }]}>
        <PageFitContext value={fitting}>
          <PageView
            page={page}
            onOpenItem={openItem}
            textWaits={typesFirst ? { at: bodyStart, asked } : undefined}
          >
            <TitleOnPage
              title={title}
              onChange={(now) => type(limitItemTitle(now))}
              onFocus={() => type(title)}
              onDone={(next) => {
                keepTitle();
                if (next && typesFirst) setAsked((was) => was + 1);
              }}
            />
          </PageView>
        </PageFitContext>
      </View>
    </View>
  );
}

/** The bar across the top of a note just captured, which pulls it down: `where` it lives and the
 *  page's tools, or the text's in their place while text is edited, and Done, which finishes the
 *  text too and puts the note away. */
function NoteBar({ where }: { where: string }) {
  const close = useCloseLayer();
  const handle = useLayerHandle();
  const tools = usePageTools();
  const { margin } = useLayout();
  const across = tools?.whole === true;
  return (
    <View {...handle.props} style={[styles.bar, { paddingHorizontal: margin }]}>
      <View style={styles.line}>
        {tools && across ? (
          <View style={styles.across}>{tools.tools}</View>
        ) : (
          <>
            <Text style={[text.label, styles.where]} numberOfLines={1} selectable={false}>
              {where}
            </Text>
            {tools?.tools}
          </>
        )}
        <Button
          title="Done"
          look="link"
          onPress={() => {
            if (!handle.justPulled()) close();
          }}
        />
      </View>
    </View>
  );
}

const titleLook = textStyle(notebookPrint.head.title.look);
const titleHeight = notebookPrint.head.title.look.size * notebookPrint.head.title.look.lineHeight;

/** The note's title where its page prints it, in its points, as a field: tapped, it brings the
 *  keyboard; Return, or leaving it, keeps what's typed, `next` after Return. */
function TitleOnPage({
  title,
  onChange,
  onFocus,
  onDone,
}: {
  title: string;
  onChange: (typed: string) => void;
  onFocus: () => void;
  onDone: (next: boolean) => void;
}) {
  const keep = useKeepPointer();
  const { sides } = notebookPrint.guides;
  return (
    <View
      {...keep}
      style={[
        styles.title,
        { left: sides, right: sides, top: notebookPrint.head.title.top, height: titleHeight },
      ]}
    >
      <TextInput
        value={title}
        accessibilityLabel="Title"
        placeholder="Title"
        placeholderTextColor={colours.faint}
        onChangeText={onChange}
        onFocus={onFocus}
        onBlur={() => onDone(false)}
        onSubmitEditing={() => onDone(true)}
        submitBehavior="blurAndSubmit"
        returnKeyType="next"
        style={[titleLook, styles.titleInput]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { zIndex: 1, backgroundColor: colours.page, paddingTop: spacing.small },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.small },
  where: { flex: 1, minWidth: 0 },
  across: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" },
  desk: { marginHorizontal: -deskMargin, marginTop: -deskMargin },
  title: { position: "absolute", pointerEvents: "auto" },
  titleInput: { flex: 1, padding: 0, margin: 0, borderWidth: 0 },
  gone: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.medium },
});
