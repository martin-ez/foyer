import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button } from "../design/buttons";
import { text } from "../design/styles";
import { colours, layers, radii, scaledTextStyle, sizes, spacing } from "../design/tokens";
import { NotebookLayer } from "../notebook/notebook-layer";
import { spokenNote } from "../notebook/notes";
import { PageFitContext, type PageFitting } from "../page/page-fit";
import { PageToolsHolder, usePageTools } from "../page/page-tools";
import { PageView } from "../page/page-view";
import { deskMargin } from "../page/sheet-camera";
import { memberColour } from "../people/members";
import { useHousehold } from "../shell/household";
import { type Opened, useCloseLayer, useLayerHandle, useOpenItem } from "../shell/layers";
import { archivedSpaceOf, type SyncState } from "../sync/household-sync";
import { headLine } from "./item-head";
import { ChangeSheet, type Changing } from "./item-sheets";
import { whoTicked } from "./task-lists";
import { RingTick, useTickInk } from "./tick-ink";
import { useTick } from "./ticking";
import { UnderItLine } from "./under-it-line";

/** A task or an event on its own page, as a layer: its head, with a task's tick, its title, when it
 *  is beside its space, and its page's tools behind one picture. Its title and when open its details
 *  on a sheet, its space asks where to move it, and a task turned into a note shows its notebook. */
export function ItemPage({ itemId, justAdded = false }: { itemId: string; justAdded?: boolean }) {
  const { state } = useHousehold();
  const close = useCloseLayer();
  const item = state.items.get(itemId);
  if (!item) return <Gone onClose={close} />;
  if (item.kind === ItemKind.NOTE) return <NotebookLayer spaceId={item.spaceId} noteId={item.id} />;
  return (
    <PageToolsHolder inTitle={false} compact>
      <ItemOnPage item={item} justAdded={justAdded} />
    </PageToolsHolder>
  );
}

function ItemOnPage({ item, justAdded }: { item: Item; justAdded: boolean }) {
  const { state } = useHousehold();
  const open = useOpenItem();
  const close = useCloseLayer();
  const [width, setWidth] = useState(0);
  const [changing, setChanging] = useState<Changing | null>(null);
  const fitting = useMemo<PageFitting>(() => ({ fit: "width" }), []);
  const space = [...state.spaces, ...state.archivedSpaces].find(({ id }) => id === item.spaceId);
  const stopChanging = () => setChanging(null);

  return (
    <View style={styles.fill} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {width > 0 ? (
        <ItemHead
          item={item}
          space={space}
          scale={width / layers.head.width}
          onChange={setChanging}
        />
      ) : null}
      <View style={styles.desk}>
        <PageFitContext value={fitting}>
          <PageView page={{ kind: "item", itemId: item.id }} onOpenItem={open}>
            {justAdded && item.kind === ItemKind.TASK ? <UnderItLine task={item} /> : null}
          </PageView>
        </PageFitContext>
      </View>
      {changing ? (
        <ChangeSheet item={item} changing={changing} onClose={stopChanging} onDeleted={close} />
      ) : null}
    </View>
  );
}

function ItemHead({
  item,
  space,
  scale,
  onChange,
}: {
  item: Item;
  space: Space | undefined;
  scale: number;
  onChange: (changing: Changing) => void;
}) {
  const { state } = useHousehold();
  const handle = useLayerHandle();
  const tick = useTick();
  const tools = usePageTools();
  const archived = archivedSpaceOf(state, item) !== undefined;
  const task = item.kind === ItemKind.TASK;
  const tickedBy = task ? whoTicked(state.items, state.completions.values()).get(item.id) : null;
  const ticked =
    tickedBy === undefined || tickedBy === null
      ? null
      : tickedBy === ""
        ? colours.black
        : memberColour(tickedBy, state.members);
  const line = headLine(item);
  const head = layers.head;
  const across = tools?.whole === true;
  const titleLine = head.title.size * head.title.lineHeight * scale;
  const openDetails = () => {
    if (!handle.justPulled()) onChange("details");
  };

  return (
    <View
      {...handle.props}
      style={[
        styles.head,
        {
          paddingTop: head.inset * scale,
          paddingHorizontal: head.inset * scale,
          paddingBottom: head.below * scale,
        },
      ]}
    >
      <View
        style={[styles.headLine, { gap: head.gap * scale }, across ? styles.under : null]}
        aria-hidden={across}
      >
        {task ? (
          <HeadTick
            title={item.title}
            ticked={ticked}
            scale={scale}
            disabled={archived}
            onTick={(done) => {
              if (!handle.justPulled()) tick(item.id, done);
            }}
          />
        ) : null}
        <View style={[styles.lines, { gap: head.lines * scale }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${line}`}
            accessibilityHint="Opens its details, to change them"
            onPress={openDetails}
          >
            <Text style={scaledTextStyle(head.title, scale)}>{item.title}</Text>
          </Pressable>
          <View style={[styles.when, { columnGap: head.gap * scale, rowGap: head.lines * scale }]}>
            <Pressable accessible={false} aria-hidden focusable={false} onPress={openDetails}>
              <Text style={scaledTextStyle(head.line, scale)}>{line}</Text>
            </Pressable>
            {space ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`In ${nameOf(space)}`}
                accessibilityHint="Asks which space to move it to"
                disabled={archived}
                onPress={() => {
                  if (!handle.justPulled()) onChange("space");
                }}
                style={({ pressed }) => [
                  styles.space,
                  {
                    paddingHorizontal: head.space.across * scale,
                    paddingVertical: head.space.down * scale,
                  },
                  pressed ? styles.pressed : null,
                ]}
              >
                <Text numberOfLines={1} style={scaledTextStyle(head.space.look, scale)}>
                  {nameOf(space)}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        {tools && !across ? (
          <View style={[styles.tools, { marginTop: (titleLine - sizes.touchTarget) / 2 }]}>
            {tools.tools}
          </View>
        ) : null}
      </View>
      {across ? (
        <View style={[styles.across, { left: head.inset * scale, right: head.inset * scale }]}>
          {tools.tools}
        </View>
      ) : null}
    </View>
  );
}

function HeadTick({
  title,
  ticked,
  scale,
  disabled,
  onTick,
}: {
  title: string;
  ticked: string | null;
  scale: number;
  disabled: boolean;
  onTick: (done: boolean) => void;
}) {
  const { tick } = layers.head;
  const size = tick.size * scale;
  const ink = useTickInk(ticked);
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={ticked !== null}
      accessibilityLabel={`Done: ${title}`}
      disabled={disabled}
      hitSlop={Math.max(0, (sizes.touchTarget - size) / 2)}
      onPress={() => onTick(ticked === null)}
      style={{ marginTop: tick.top * scale }}
    >
      {({ pressed }) => (
        <RingTick size={size} line={tick.line * scale} ink={ink} pressed={pressed} />
      )}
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

function nameOf(space: Space): string {
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  head: { zIndex: 1, backgroundColor: colours.page },
  headLine: { flexDirection: "row", alignItems: "flex-start" },
  under: { opacity: 0, pointerEvents: "none" },
  tools: { marginRight: -(sizes.touchTarget - sizes.icon.large) / 2 },
  across: { position: "absolute", top: 0, bottom: 0, flexDirection: "row", alignItems: "center" },
  lines: { flex: 1 },
  when: { flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  space: { maxWidth: "100%", borderRadius: radii.round, backgroundColor: colours.surface },
  pressed: { backgroundColor: colours.rule },
  desk: { flex: 1, marginHorizontal: -deskMargin, marginTop: -deskMargin },
  gone: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.medium },
});
