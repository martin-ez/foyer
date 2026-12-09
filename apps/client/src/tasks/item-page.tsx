import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { EventEditor, spacesWithCalendar } from "../calendar/event-editor";
import { Button } from "../design/buttons";
import { Picture } from "../design/pictures";
import { text, useLayout } from "../design/styles";
import { colours, layers, radii, scaledTextStyle, sizes, spacing } from "../design/tokens";
import { NotebookLayer } from "../notebook/notebook-layer";
import { PageFitContext, type PageFitting } from "../page/page-fit";
import { PageToolsHolder, usePageTools } from "../page/page-tools";
import { PageView } from "../page/page-view";
import { deskMargin } from "../page/sheet-camera";
import { memberColour } from "../people/members";
import { useHousehold } from "../shell/household";
import { type Opened, useCloseLayer, useLayerHandle, useOpenItem } from "../shell/layers";
import { Sheet, SheetBody, SheetHeading } from "../shell/sheets";
import { archivedSpaceOf, type SyncState } from "../sync/household-sync";
import { headLine } from "./item-head";
import { TaskEditor } from "./task-editor";
import { canMoveTo, doneTasks, whoTicked } from "./task-lists";
import { useTick } from "./ticking";

type Changing = "details" | "space" | null;

/** A task or an event on its own page, as a layer: its head, with a task's tick, its title, when it
 *  is, its space and its page's tools, over its page. The line under the title opens its details on
 *  a sheet, its space asks where to move it, and a task turned into a note shows its space's
 *  notebook. On a phone, the page's tools are behind one picture. */
export function ItemPage({ itemId }: { itemId: string }) {
  const { state } = useHousehold();
  const close = useCloseLayer();
  const { wide } = useLayout();
  const item = state.items.get(itemId);
  if (!item) return <Gone onClose={close} />;
  if (item.kind === ItemKind.NOTE) return <NotebookLayer spaceId={item.spaceId} noteId={item.id} />;
  return (
    <PageToolsHolder inTitle={false} compact={!wide}>
      <ItemOnPage item={item} />
    </PageToolsHolder>
  );
}

function ItemOnPage({ item }: { item: Item }) {
  const { state, sync } = useHousehold();
  const open = useOpenItem();
  const close = useCloseLayer();
  const [width, setWidth] = useState(0);
  const [changing, setChanging] = useState<Changing>(null);
  const fitting = useMemo<PageFitting>(() => ({ fit: "width" }), []);
  const space = [...state.spaces, ...state.archivedSpaces].find(({ id }) => id === item.spaceId);
  const task = item.kind === ItemKind.TASK;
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
          <PageView page={{ kind: "item", itemId: item.id }} onOpenItem={open} />
        </PageFitContext>
      </View>
      {changing === "details" ? (
        <Sheet label={`${kindName(item)}: ${item.title}`} onClose={stopChanging}>
          <SheetHeading title={kindName(item)} label onClose={stopChanging} />
          <SheetBody>
            {task ? (
              <TaskEditor
                task={item}
                done={doneTasks(state.items, state.completions.values()).has(item.id)}
                state={state}
                sync={sync}
                onOpenTask={open}
                onDeleted={close}
              />
            ) : (
              <EventEditor
                event={item}
                spaces={spacesWithCalendar(state.spaces)}
                onSheet
                onOpenTask={open}
                onClose={close}
              />
            )}
          </SheetBody>
        </Sheet>
      ) : null}
      {changing === "space" && space ? (
        <Sheet label={`Move “${item.title}”`} onClose={stopChanging}>
          <SheetHeading title={`Move “${item.title}”`} onClose={stopChanging} />
          <SheetBody>
            <MoveTo item={item} state={state} onMoved={stopChanging} />
          </SheetBody>
        </Sheet>
      ) : null}
    </View>
  );
}

/** An item's head, `scale` times its size on the boards: a task's tick, its title over when it is,
 *  which opens its details, its space, which asks where to move it, and its page's tools, which
 *  take the whole head while its text is placed or edited. */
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.title}, ${line}`}
          accessibilityHint="Opens its details, to change them"
          onPress={() => {
            if (!handle.justPulled()) onChange("details");
          }}
          style={[styles.lines, { gap: head.lines * scale }]}
        >
          <Text style={scaledTextStyle(head.title, scale)}>{item.title}</Text>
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
                marginTop: head.space.top * scale,
                paddingHorizontal: head.space.across * scale,
                paddingVertical: head.space.down * scale,
              },
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={scaledTextStyle(head.space.look, scale)}>{nameOf(space)}</Text>
          </Pressable>
        ) : null}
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

function MoveTo({ item, state, onMoved }: { item: Item; state: SyncState; onMoved: () => void }) {
  const { sync } = useHousehold();
  const event = item.kind === ItemKind.EVENT;
  const others = event
    ? spacesWithCalendar(state.spaces).filter(({ id }) => id !== item.spaceId)
    : state.spaces.filter(
        ({ id }) => id !== item.spaceId && canMoveTo(item, id, state.items, state.spaces),
      );
  if (event && item.seriesId !== "") {
    return (
      <Text style={text.detail}>A repeating event moves with its series, in Google Calendar.</Text>
    );
  }
  if (others.length === 0) {
    return (
      <Text style={text.detail}>
        {event
          ? "No other space has a Google calendar for it."
          : "No other space can take it with the items under it."}
      </Text>
    );
  }
  return (
    <View style={styles.choices}>
      {others.map((space) => (
        <Button
          key={space.id}
          title={nameOf(space)}
          accessibilityLabel={`Move to ${nameOf(space)}`}
          onPress={() => {
            if (event) sync.moveEvent(item.id, space.id);
            else sync.moveTask(item.id, space.id);
            onMoved();
          }}
        />
      ))}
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
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={ticked !== null}
      accessibilityLabel={`Done: ${title}`}
      disabled={disabled}
      hitSlop={Math.max(0, (sizes.touchTarget - size) / 2)}
      onPress={() => onTick(ticked === null)}
      style={[
        styles.tick,
        { width: size, height: size, marginTop: tick.top * scale, borderWidth: tick.line * scale },
      ]}
    >
      {ticked === null ? null : (
        <View style={[styles.tickMark, { top: -tick.line * scale, left: -tick.line * scale }]}>
          <Picture picture="tick" size={size} colour={ticked} />
        </View>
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

/** What a layer holds, for screen readers and its Close button: an item's title, or a space's
 *  notebook. */
export function layerLabel(opened: Opened, state: SyncState): string {
  const item = opened.kind === "item" ? state.items.get(opened.itemId) : undefined;
  if (opened.kind === "item" && item?.kind !== ItemKind.NOTE) return item?.title ?? "Item";
  const spaceId = opened.kind === "notebook" ? opened.spaceId : item?.spaceId;
  const space = [...state.spaces, ...state.archivedSpaces].find(({ id }) => id === spaceId);
  return `${space ? nameOf(space) : "Space"} notebook`;
}

function kindName(item: Item): string {
  return item.kind === ItemKind.EVENT ? "Event" : "Task";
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
  space: { borderRadius: radii.round, backgroundColor: colours.surface },
  pressed: { backgroundColor: colours.rule },
  tick: { borderRadius: radii.round, borderColor: colours.faint },
  tickMark: { position: "absolute" },
  desk: { flex: 1, marginHorizontal: -deskMargin, marginTop: -deskMargin },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.small },
  gone: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.medium },
});
