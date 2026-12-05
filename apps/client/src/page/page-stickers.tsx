import type { PageSize } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Sticker, StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { stuck, text } from "../design/styles";
import { boxShadow, colours, depth, lines, radii, sizes, spacing } from "../design/tokens";
import { CheckMark } from "../tasks/checkbox";
import { describeSticker } from "./describe-sticker";
import type { Point } from "./sheet-camera";
import { useStickerDrag } from "./sticker-drag";
import { keepOnPage, stickerSize } from "./sticker-layout";

/** The stickers on a page, stacked bottom first, in its own points, for a `PageSheet` to hold. One
 *  whose item the member sees can be dragged and tapped, and a task's ticked; one whose item they
 *  can't see is drawn hidden, in its spot and shape, and stays put. */
export function PageStickers({
  pageId,
  stickers,
  items,
  isDone,
  isFixed = () => false,
  page,
  placeOf = (sticker) => sticker,
  reachOf = () => null,
  onSelect,
  onMove,
  onTick,
}: {
  pageId: string;
  stickers: readonly Sticker[];
  items: ReadonlyMap<string, Item>;
  /** Whether the task a sticker shows is done, on its day on a calendar page. */
  isDone: (sticker: Sticker) => boolean;
  /** Whether a sticker can only be tapped, not moved or ticked, as one in an archived space. */
  isFixed?: (sticker: Sticker) => boolean;
  page: PageSize;
  /** Where a sticker is drawn, by default its own spot. */
  placeOf?: (sticker: Sticker) => Point;
  /** How far down the page from its top its item lasts, in points, or null to show nothing. */
  reachOf?: (sticker: Sticker) => number | null;
  /** Called when a sticker is tapped. */
  onSelect: (stickerId: string) => void;
  /** Called when a sticker is let go somewhere else, with its new top-left corner. */
  onMove: (stickerId: string, to: Point) => void;
  /** Called when a task's checkbox is tapped, with whether its task should now be done. */
  onTick: (sticker: Sticker, done: boolean) => void;
}) {
  return stickers.map((sticker) => {
    const done = isDone(sticker);
    return (
      <StickerView
        key={sticker.id}
        sticker={sticker}
        item={items.get(sticker.itemId)}
        done={done}
        fixed={isFixed(sticker)}
        size={stickerSize(sticker.kind, pageId)}
        page={page}
        place={placeOf(sticker)}
        reach={reachOf(sticker)}
        onSelect={() => onSelect(sticker.id)}
        onMove={(to) => onMove(sticker.id, to)}
        onTick={() => onTick(sticker, !done)}
      />
    );
  });
}

function StickerView({
  sticker,
  item,
  done,
  fixed,
  size,
  page,
  place,
  reach,
  onSelect,
  onMove,
  onTick,
}: {
  sticker: Sticker;
  item: Item | undefined;
  done: boolean;
  fixed: boolean;
  size: PageSize;
  page: PageSize;
  place: Point;
  reach: number | null;
  onSelect: () => void;
  onMove: (to: Point) => void;
  onTick: () => void;
}) {
  const [dragged, setDragged] = useState<Point | null>(null);
  const to = (by: Point) => keepOnPage({ x: place.x + by.x, y: place.y + by.y }, size, page);
  const drag = useStickerDrag(
    {
      dragged: (by) => {
        if (!fixed) setDragged(by);
      },
      dropped: (by) => {
        setDragged(null);
        if (!fixed) onMove(to(by));
      },
      tapped: () => {
        setDragged(null);
        onSelect();
      },
      cancelled: () => setDragged(null),
    },
    item !== undefined,
  );
  const at = dragged ? to(dragged) : { x: place.x, y: place.y };
  const task = sticker.kind === StickerKind.TASK;
  const event = sticker.kind === StickerKind.EVENT;
  const note = sticker.kind === StickerKind.NOTE;
  const titled = event || note;
  const lines = size.height < 40 ? 1 : 2;
  const look = !item
    ? task || titled
      ? styles.hidden
      : styles.outline
    : task
      ? styles.task
      : event
        ? styles.event
        : note
          ? styles.note
          : styles.outline;
  const frame = !item
    ? styles.hiddenFrame
    : task
      ? styles.taskFrame
      : note
        ? styles.noteFrame
        : styles.eventFrame;

  return (
    <>
      <View
        {...drag}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${describeSticker(sticker, item)}${fixed && item ? ", archived" : ""}`}
        accessibilityState={{ disabled: item === undefined }}
        style={[
          styles.sticker,
          { left: at.x, top: at.y, width: size.width, height: size.height },
          task ? styles.roomForCheckbox : null,
          look,
          dragged ? styles.lifted : null,
        ]}
      >
        {task || titled ? <View style={[styles.frame, frame]} /> : null}
        {task && item ? (
          <View style={styles.words}>
            <Text
              style={[styles.title, done ? styles.done : null]}
              numberOfLines={item.repeat ? 1 : lines}
            >
              {item.title}
            </Text>
            {item.repeat && lines > 1 ? (
              <Text style={styles.next}>Repeats, next on {item.date}</Text>
            ) : null}
          </View>
        ) : null}
        {titled && item ? (
          <View style={styles.words}>
            <Text style={styles.title} numberOfLines={lines}>
              {item.title}
            </Text>
          </View>
        ) : null}
      </View>
      {item && reach !== null ? (
        <View
          style={[
            styles.reach,
            { left: at.x, top: at.y, height: Math.max(reach, 2) },
            dragged ? styles.aboveLifted : null,
          ]}
        />
      ) : null}
      {task && item ? (
        <StickerCheckbox
          title={item.title}
          done={done}
          fixed={fixed}
          at={{ x: at.x, y: at.y + (size.height - sizes.stickerCheckbox) / 2 }}
          lifted={dragged !== null}
          onTick={onTick}
        />
      ) : null}
    </>
  );
}

function StickerCheckbox({
  title,
  done,
  fixed,
  at,
  lifted,
  onTick,
}: {
  title: string;
  done: boolean;
  fixed: boolean;
  at: Point;
  lifted: boolean;
  onTick: () => void;
}) {
  const press = useStickerDrag(
    { dragged: () => {}, dropped: () => {}, tapped: onTick, cancelled: () => {} },
    !fixed,
  );
  return (
    <View
      {...press}
      accessible
      accessibilityRole="checkbox"
      accessibilityLabel={`Done: ${title}`}
      aria-checked={done}
      aria-disabled={fixed}
      style={[styles.checkbox, { left: at.x, top: at.y }, lifted ? styles.aboveLifted : null]}
    >
      <CheckMark checked={done} />
    </View>
  );
}

const styles = StyleSheet.create({
  sticker: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: spacing.medium,
    paddingRight: spacing.medium,
    borderRadius: radii.corner,
    pointerEvents: "auto",
  },
  roomForCheckbox: { paddingLeft: sizes.stickerCheckbox },
  event: { backgroundColor: colours.eventSticker, ...stuck },
  task: { backgroundColor: colours.taskSticker, ...stuck },
  note: { backgroundColor: colours.sticker, ...stuck },
  hidden: { backgroundColor: colours.hiddenSticker },
  frame: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    borderRadius: radii.corner,
    borderWidth: lines.border,
    overflow: "hidden",
    pointerEvents: "none",
  },
  eventFrame: { borderColor: colours.eventEdge },
  taskFrame: { borderColor: colours.taskEdge },
  noteFrame: { borderColor: colours.noteEdge },
  hiddenFrame: { borderColor: colours.hiddenEdge },
  outline: { borderColor: colours.faint, borderWidth: lines.border, borderStyle: "dashed" },
  lifted: { zIndex: 1, boxShadow: boxShadow(depth.lifted) },
  aboveLifted: { zIndex: 2 },
  reach: {
    position: "absolute",
    width: sizes.reach,
    borderRadius: sizes.reach / 2,
    backgroundColor: colours.reach,
    pointerEvents: "none",
  },
  checkbox: {
    position: "absolute",
    width: sizes.stickerCheckbox,
    height: sizes.stickerCheckbox,
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "auto",
  },
  words: { flex: 1 },
  title: text.stickerTitle,
  next: text.stickerLine,
  done: { color: colours.faint, textDecorationLine: "line-through" },
});
