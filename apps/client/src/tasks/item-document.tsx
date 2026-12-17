import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useMemo, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, PictureButton } from "../design/buttons";
import { Picture } from "../design/pictures";
import { text, useLayout } from "../design/styles";
import {
  colours,
  documents,
  holdToLift,
  sizes,
  spacing,
  lines as strokes,
  textStyle,
} from "../design/tokens";
import { NotebookLayer } from "../notebook/notebook-layer";
import { pagesOfNote, spokenNote, titleOf } from "../notebook/notes";
import { memberColour } from "../people/members";
import { useHousehold } from "../shell/household";
import {
  type LayerHandle,
  type Opened,
  useCloseLayer,
  useLayerBelow,
  useLayerHandle,
  useOpenItem,
} from "../shell/layers";
import { useToday } from "../shell/today";
import { SpaceTab } from "../spaces/space-tab";
import { archivedSpaceOf, type SyncState } from "../sync/household-sync";
import { LineEditor, type LineLook, type LineLooks, type LineRow } from "../text/line-editor";
import { liftSlop } from "../text/line-lifting";
import type { Line, LineKind } from "../text/lines";
import { useDocumentEditing } from "./document-editing";
import { headLine } from "./item-head";
import { ChangeSheet, type Changing } from "./item-sheets";
import { KindMark, SecondLine } from "./list-row";
import { rowDetails } from "./row-details";
import { whoTicked } from "./task-lists";
import { RingTick, StruckTitle, useTickInk } from "./tick-ink";
import { useTick } from "./ticking";

/** A task or an event opened as its document, in a layer: its head, each part tapped to change it,
 *  over its lines, typed as a space's list is, waiting for typing if the capture `justAdded` it. A
 *  task turned into a note shows its notebook. */
export function ItemDocument({
  itemId,
  justAdded = false,
}: {
  itemId: string;
  justAdded?: boolean;
}) {
  const { state } = useHousehold();
  const close = useCloseLayer();
  const item = state.items.get(itemId);
  if (!item) return <Gone onClose={close} />;
  if (item.kind === ItemKind.NOTE) return <NotebookLayer spaceId={item.spaceId} noteId={item.id} />;
  return <Document item={item} justAdded={justAdded} />;
}

function Document({ item, justAdded }: { item: Item; justAdded: boolean }) {
  const { state, sync } = useHousehold();
  const open = useOpenItem();
  const close = useCloseLayer();
  const below = useLayerBelow();
  const handle = useLayerHandle();
  const tick = useTick();
  const today = useToday();
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();
  const [changing, setChanging] = useState<{ itemId: string; changing: Changing } | null>(null);
  const atTop = useRef(true);
  const pull = usePullAtTop(handle, atTop);
  const archived = archivedSpaceOf(state, item) !== undefined;
  const ticked = useMemo(
    () => whoTicked(state.items, state.completions.values()),
    [state.items, state.completions],
  );
  const inkOf = (itemId: string): string | null => {
    const by = ticked.get(itemId);
    if (by === undefined) return null;
    return by === "" ? colours.black : memberColour(by, state.members);
  };
  const editing = useDocumentEditing({
    item,
    state,
    sync,
    readOnly: archived,
    startsTyping: justAdded,
    onOpen: (itemId) => open(itemId),
    onTick: (itemId) => tick(itemId, !ticked.has(itemId)),
    onDate: (itemId) => setChanging({ itemId, changing: "details" }),
  });
  const changed = changing ? state.items.get(changing.itemId) : undefined;
  const space = [...state.spaces, ...state.archivedSpaces].find(({ id }) => id === item.spaceId);
  const parent = item.parentId === "" ? undefined : state.items.get(item.parentId);
  const goBack = (to: Item) => {
    if (opens(below, to)) close();
    else open(to.id);
  };

  const rowOf = (line: Line): LineRow | null => {
    const child = state.items.get(line.id);
    if (!child || child.parentId !== item.id) {
      return line.kind === "task" ? { mark: <WaitingRing /> } : null;
    }
    if (child.kind === ItemKind.TASK) {
      const ink = inkOf(child.id);
      const details = rowDetails(child, { today });
      return {
        words:
          ink === null ? undefined : (
            <DoneTitle title={child.title} ink={ink} onOpen={() => open(child.id)} />
          ),
        under: details.length > 0 ? <SecondLine details={details} /> : undefined,
      };
    }
    const details =
      child.kind === ItemKind.EVENT
        ? rowDetails(child, { today })
        : [{ text: notePages(pagesOfNote(child.id, state.pages.values()).length) }];
    return {
      mark: <KindMark kind={child.kind} />,
      words: <OpenedTitle item={child} onOpen={() => open(child.id)} />,
      under: <SecondLine details={details} />,
    };
  };

  const phone = !wide;
  return (
    <View
      style={[
        styles.fill,
        phone
          ? {
              paddingTop: insets.top + documents.phone.top,
              paddingHorizontal: documents.phone.across,
            }
          : { paddingTop: documents.inset.top, paddingHorizontal: documents.inset.across },
      ]}
    >
      <DocumentHead
        item={item}
        parent={parent}
        space={space}
        phone={phone}
        archived={archived}
        ink={item.kind === ItemKind.TASK ? inkOf(item.id) : null}
        handle={handle}
        onTick={(done) => tick(item.id, done)}
        onChange={(what) => setChanging({ itemId: item.id, changing: what })}
        onBack={goBack}
        onClose={close}
      />
      <View style={styles.fill} {...(phone ? pull : null)}>
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[styles.lines, { paddingBottom: insets.bottom + spacing.large }]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          bounces={!phone}
          scrollEventThrottle={16}
          onScroll={({ nativeEvent }) => {
            atTop.current = nativeEvent.contentOffset.y <= 0;
          }}
        >
          <LineEditor
            typing={editing.typing}
            looks={documentLooks}
            editable={editing.editable}
            doneBy={inkOf}
            rowOf={rowOf}
            placeholder={
              item.kind === ItemKind.TASK ? "A subtask, or a few words on it" : "A few words on it"
            }
          />
        </ScrollView>
      </View>
      {changing && changed ? (
        <ChangeSheet
          item={changed}
          changing={changing.changing}
          onClose={() => setChanging(null)}
          onDeleted={changed.id === item.id ? close : () => setChanging(null)}
        />
      ) : null}
    </View>
  );
}

function DocumentHead({
  item,
  parent,
  space,
  phone,
  archived,
  ink,
  handle,
  onTick,
  onChange,
  onBack,
  onClose,
}: {
  item: Item;
  parent: Item | undefined;
  space: Space | undefined;
  phone: boolean;
  archived: boolean;
  ink: string | null;
  handle: LayerHandle;
  onTick: (done: boolean) => void;
  onChange: (changing: Changing) => void;
  onBack: (to: Item) => void;
  onClose: () => void;
}) {
  const head = documents.head;
  const line = headLine(item);
  const tapped = (then: () => void) => () => {
    if (!handle.justPulled()) then();
  };
  const title = textStyle(head.title);
  return (
    <View {...handle.props} style={styles.head}>
      {parent ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Under ${spokenTitle(parent)}`}
          accessibilityHint="Goes back to it"
          onPress={tapped(() => onBack(parent))}
          style={styles.under}
        >
          <Picture picture="previous" size={head.under.chevron} colour={colours.label} />
          <Text style={underLook} numberOfLines={1}>
            Under {titleOf(parent)}
          </Text>
        </Pressable>
      ) : null}
      <View style={styles.titleRow}>
        {item.kind === ItemKind.TASK ? (
          <HeadTick
            title={item.title}
            ink={ink}
            disabled={archived}
            onTick={tapped}
            onDone={onTick}
          />
        ) : null}
        <View style={styles.titles}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${line}`}
            accessibilityHint="Opens its details, to change them"
            onPress={tapped(() => onChange("details"))}
          >
            <Text
              style={[
                title,
                phone
                  ? {
                      fontSize: head.phoneTitle,
                      lineHeight: Math.round(head.phoneTitle * head.title.lineHeight),
                    }
                  : null,
              ]}
            >
              {item.title}
            </Text>
          </Pressable>
          <View style={styles.secondLine}>
            <Pressable
              accessible={false}
              aria-hidden
              focusable={false}
              onPress={tapped(() => onChange("details"))}
            >
              <Text style={lineLook}>{line}</Text>
            </Pressable>
            {space ? (
              <>
                <Text aria-hidden style={lineLook}>
                  ·
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`In ${nameOf(space)}`}
                  accessibilityHint="Asks which space to move it to"
                  disabled={archived}
                  onPress={tapped(() => onChange("space"))}
                  style={styles.space}
                >
                  <SpaceTab colour={space.colour} />
                  <Text style={lineLook} numberOfLines={1}>
                    {nameOf(space)}
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>
        <View style={styles.close}>
          <PictureButton label={`Close ${item.title}`} picture="cross" quiet onPress={onClose} />
        </View>
      </View>
    </View>
  );
}

function HeadTick({
  title,
  ink,
  disabled,
  onTick,
  onDone,
}: {
  title: string;
  ink: string | null;
  disabled: boolean;
  onTick: (then: () => void) => () => void;
  onDone: (done: boolean) => void;
}) {
  const { tick } = documents.head;
  const ticking = useTickInk(ink);
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={ink !== null}
      accessibilityLabel={`Done: ${title}`}
      disabled={disabled}
      hitSlop={(sizes.touchTarget - tick.size) / 2}
      onPress={onTick(() => onDone(ink === null))}
      style={styles.tick}
    >
      {({ pressed }) => (
        <RingTick size={tick.size} line={tick.line} ink={ticking} pressed={pressed} />
      )}
    </Pressable>
  );
}

function WaitingRing() {
  const ink = useTickInk(null);
  return <RingTick size={lines.ring} line={strokes.stroke} ink={ink} pressed={false} />;
}

function DoneTitle({ title, ink, onOpen }: { title: string; ink: string; onOpen: () => void }) {
  const ticking = useTickInk(ink);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint="Opens it"
      onPress={onOpen}
      style={styles.opened}
    >
      <StruckTitle text={title} look={taskLook} ink={ticking} />
    </Pressable>
  );
}

function OpenedTitle({ item, onOpen }: { item: Item; onOpen: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.kind === ItemKind.NOTE ? spokenNote(item) : item.title}
      accessibilityHint="Opens it"
      onPress={onOpen}
      style={styles.opened}
    >
      <Text style={taskLook}>{titleOf(item)}</Text>
    </Pressable>
  );
}

function Gone({ onClose }: { onClose: () => void }) {
  return (
    <View style={styles.gone}>
      <Text style={text.message}>This isn't here any more.</Text>
      <Button title="Close" onPress={onClose} />
    </View>
  );
}

/** What a layer holds, for screen readers and its Close button: an item's title, a space's
 *  notebook, or a note just captured, by its name once it's made. */
export function layerLabel(opened: Opened, state: SyncState): string {
  if (opened.kind === "note") {
    const note = state.items.get(opened.noteId);
    return note ? spokenNote(note) : "New note";
  }
  const item = opened.kind === "item" ? state.items.get(opened.itemId) : undefined;
  if (opened.kind === "item" && item?.kind !== ItemKind.NOTE) return item?.title ?? "Item";
  const spaceId = opened.kind === "notebook" ? opened.spaceId : item?.spaceId;
  const space = [...state.spaces, ...state.archivedSpaces].find(({ id }) => id === spaceId);
  return `${space ? nameOf(space) : "Space"} notebook`;
}

/** Whether a layer holds a task's or an event's document, rather than a notebook or a note's page,
 *  as a task turned into a note shows its notebook. */
export function holdsDocument(opened: Opened, state: SyncState): boolean {
  return opened.kind === "item" && state.items.get(opened.itemId)?.kind !== ItemKind.NOTE;
}

function opens(layer: Opened | null, item: Item): boolean {
  if (layer?.kind === "item") return layer.itemId === item.id;
  return layer?.kind === "notebook" && layer.noteId === item.id;
}

type Touch = { x: number; y: number; at: number; moved: boolean };

function usePullAtTop(handle: LayerHandle, atTop: { current: boolean }): ViewProps {
  const touch = useRef<Touch | null>(null);
  const takes = handle.props.onMoveShouldSetResponderCapture;
  const heldStill = () => {
    const now = touch.current;
    return now !== null && !now.moved && Date.now() - now.at >= holdToLift;
  };
  return {
    ...handle.props,
    onTouchStart: ({ nativeEvent }: GestureResponderEvent) => {
      touch.current = { x: nativeEvent.pageX, y: nativeEvent.pageY, at: Date.now(), moved: false };
    },
    onTouchMove: ({ nativeEvent }: GestureResponderEvent) => {
      const now = touch.current;
      if (!now || now.moved || heldStill()) return;
      now.moved = Math.hypot(nativeEvent.pageX - now.x, nativeEvent.pageY - now.y) > liftSlop;
    },
    onMoveShouldSetResponderCapture: (event: GestureResponderEvent) =>
      atTop.current && !heldStill() && (takes?.(event) ?? false),
  };
}

function spokenTitle(item: Item): string {
  return item.kind === ItemKind.NOTE ? spokenNote(item) : item.title;
}

function notePages(count: number): string {
  return `Note · ${count} ${count === 1 ? "page" : "pages"}`;
}

function nameOf(space: Space): string {
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

const lines = documents.lines;

function lookOf({
  look,
  lineHeight,
  above,
}: {
  look: Parameters<typeof textStyle>[0];
  lineHeight: number;
  above: number;
}): LineLook {
  const style = textStyle(look);
  return {
    size: look.size,
    lineHeight,
    bold: look.weight !== "regular",
    weight: style.fontWeight,
    above,
    drop: 0,
    colour: colours[look.colour],
    family: style.fontFamily,
    letterSpacing: style.letterSpacing,
    capitals: look.capitals,
  };
}

const kindLooks: Record<LineKind, LineLook> = {
  paragraph: lookOf(lines.paragraph),
  heading1: lookOf(lines.heading1),
  heading2: lookOf(lines.heading2),
  heading3: lookOf(lines.heading3),
  task: lookOf(lines.task),
  bulleted: lookOf(lines.listed),
  numbered: lookOf(lines.listed),
};

const documentLooks: LineLooks = {
  of: (kind) => kindLooks[kind],
  colour: colours[lines.paragraph.look.colour],
  family: textStyle(lines.paragraph.look).fontFamily ?? "",
  step: lines.step,
  marker: lines.column,
  ring: lines.ring,
  markerColour: colours[lines.marker.colour],
  centredMarkers: true,
};

const taskLook = { ...textStyle(lines.task.look), lineHeight: lines.task.lineHeight };
const underLook = textStyle(documents.head.under.look);
const lineLook = textStyle(documents.head.line);

const styles = StyleSheet.create({
  fill: { flex: 1 },
  head: { paddingBottom: documents.below },
  under: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: documents.head.under.gap,
    marginBottom: documents.head.under.below,
  },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: documents.head.gap },
  tick: { marginTop: documents.head.tick.top },
  titles: { flex: 1, minWidth: 0, gap: documents.head.lines },
  secondLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: sizes.spaceTab.gap,
  },
  space: { flexDirection: "row", alignItems: "center", gap: sizes.spaceTab.gap, flexShrink: 1 },
  close: {
    marginTop: -documents.head.close.over,
    marginRight: -documents.head.close.beyond,
  },
  lines: { flexGrow: 1 },
  opened: { alignSelf: "flex-start" },
  gone: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.medium },
});
