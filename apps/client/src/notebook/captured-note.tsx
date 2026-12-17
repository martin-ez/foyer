import { limitItemTitle } from "@foyer/shared";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useMemo, useRef, useState } from "react";
import { Keyboard, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { captureSpaces, spaceName } from "../capture/capture-start";
import { Button, Chip, Sinking } from "../design/buttons";
import { MenuPanel } from "../design/menu";
import { text, useLayout } from "../design/styles";
import { colours, notebookPrint, radii, sizes, spacing, textStyle } from "../design/tokens";
import { deskHeightFor } from "../page/beside-list";
import { type OpenPage, sizeOf } from "../page/open-page";
import { PageFitContext, type PageFitting } from "../page/page-fit";
import { PageToolsHolder } from "../page/page-tools";
import { PageView } from "../page/page-view";
import { deskMargin } from "../page/sheet-camera";
import { useHousehold } from "../shell/household";
import { useCloseLayer, useLayerHandle, useOpenItem, useWhenLayerCloses } from "../shell/layers";
import { useToday } from "../shell/today";
import { SpaceTab } from "../spaces/space-tab";
import { useKeepPointer } from "../text/keep-pointer";
import { untitledNoteTitle, whereNoteLives } from "./notes";

/** A note just captured, alone on its first page as a layer, its title a field, written on as a
 *  notebook's page is, under a bar saying where it lives, which a tap moves to another space, with
 *  Done, which, as pulling it down, puts it into its notebook, or back into the capture button
 *  while nothing has made it. */
export function CapturedNote({ spaceId, noteId }: { spaceId: string; noteId: string }) {
  return (
    <PageToolsHolder>
      <NoteOnItsPage spaceId={spaceId} noteId={noteId} />
    </PageToolsHolder>
  );
}

const cursorWaitsInTheBody = Platform.OS === "web";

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
  const livesIn = note?.spaceId ?? sync.freshNoteOf(noteId)?.spaceId ?? spaceId;
  const space = [...state.spaces, ...state.archivedSpaces].find(({ id }) => id === livesIn);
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
      <NoteBar
        where={where}
        livesIn={livesIn}
        onMove={(spaceId) => sync.moveNote(noteId, spaceId)}
      />
      <View style={[styles.desk, { height: Math.max(0, deskHeight) }]}>
        <PageFitContext value={fitting}>
          <PageView
            page={page}
            onOpenItem={openItem}
            typedByTap
            textWaits={cursorWaitsInTheBody ? { at: bodyStart, asked } : undefined}
          >
            <TitleOnPage
              title={title}
              onChange={(now) => type(limitItemTitle(now))}
              onFocus={() => type(title)}
              onDone={(next) => {
                keepTitle();
                if (next && cursorWaitsInTheBody) setAsked((was) => was + 1);
              }}
            />
          </PageView>
        </PageFitContext>
      </View>
    </View>
  );
}

function NoteBar({
  where,
  livesIn,
  onMove,
}: {
  where: string;
  livesIn: string;
  onMove: (spaceId: string) => void;
}) {
  const { state } = useHousehold();
  const close = useCloseLayer();
  const handle = useLayerHandle();
  const { margin } = useLayout();
  const [moving, setMoving] = useState(false);
  return (
    <View {...handle.props} style={[styles.bar, { paddingHorizontal: margin }]}>
      <View style={styles.line}>
        <View style={styles.where}>
          <Sinking
            accessibilityRole="button"
            accessibilityLabel={`Where it lives: ${where}`}
            aria-haspopup="menu"
            aria-expanded={moving}
            onPress={() => {
              if (!handle.justPulled()) setMoving((was) => !was);
            }}
            look={(pressed) => [styles.whereButton, pressed || moving ? styles.pressed : null]}
          >
            <Text style={text.label} numberOfLines={1} selectable={false}>
              {where}
            </Text>
          </Sinking>
          {moving ? (
            <MenuPanel heading="Move to another space" fromStart>
              <View
                style={styles.spaces}
                accessibilityRole="radiogroup"
                accessibilityLabel="Where it lives"
              >
                {captureSpaces("note", state.spaces).map((each) => (
                  <Chip
                    key={each.id}
                    title={spaceName(each)}
                    label={spaceName(each)}
                    before={<SpaceTab colour={each.colour} />}
                    chosen={each.id === livesIn}
                    onPress={() => {
                      setMoving(false);
                      if (each.id !== livesIn) onMove(each.id);
                    }}
                  />
                ))}
              </View>
            </MenuPanel>
          ) : null}
        </View>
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
  where: { flex: 1, minWidth: 0, alignItems: "flex-start" },
  whereButton: {
    maxWidth: "100%",
    minHeight: sizes.touchTarget,
    justifyContent: "center",
    marginLeft: -spacing.small,
    paddingHorizontal: spacing.small,
    borderRadius: radii.round,
  },
  pressed: { backgroundColor: colours.shade },
  spaces: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
  desk: { marginHorizontal: -deskMargin, marginTop: -deskMargin },
  title: { position: "absolute", pointerEvents: "auto" },
  titleInput: { flex: 1, padding: 0, margin: 0, borderWidth: 0 },
  gone: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.medium },
});
