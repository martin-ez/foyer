import { calendarPageOf, type PageSize } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Sticker, StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { feel, useLift } from "../design/motion";
import { Picture, Scribble } from "../design/pictures";
import { notchShade, stuck, text, textState } from "../design/styles";
import { colours, lines, radii, sizes } from "../design/tokens";
import { NoteInSmall } from "../notebook/note-in-small";
import { titleOf } from "../notebook/notes";
import { useToday } from "../shell/today";
import { SecondLine } from "../tasks/list-row";
import { rowDetails } from "../tasks/row-details";
import { describeSticker, stickerClock } from "./describe-sticker";
import type { Point } from "./sheet-camera";
import { useStickerDrag } from "./sticker-drag";
import { keepOnPage, stickerSize } from "./sticker-layout";

type Shape = "label" | "ticket" | "slip";

const shapes: Partial<Record<StickerKind, Shape>> = {
  [StickerKind.TASK]: "label",
  [StickerKind.EVENT]: "ticket",
  [StickerKind.NOTE]: "slip",
};

type Look = (typeof sizes.sticker)["twoLines" | "oneLine"];

/** The stickers on a page, stacked bottom first, in its own points, for a `PageSheet` to hold. One
 *  whose item the member sees can be dragged and tapped, and a task's ticked; one whose item they
 *  can't see is drawn in its spot and shape, its contents scribbled over, and stays put. */
export function PageStickers({
  pageId,
  stickers,
  items,
  tickedBy,
  isFixed = () => false,
  isPinned = () => false,
  page,
  placeOf = (sticker) => sticker,
  reachOf = () => null,
  onSelect,
  onMove,
  onTick,
  levelOf = () => 0,
  top = 1,
}: {
  pageId: string;
  stickers: readonly Sticker[];
  items: ReadonlyMap<string, Item>;
  /** The colour of whoever ticked the task a sticker shows, on its day on a calendar page, or null
   *  while it's open. */
  tickedBy: (sticker: Sticker) => string | null;
  /** Whether a sticker can only be tapped, not moved or ticked, as one in an archived space. */
  isFixed?: (sticker: Sticker) => boolean;
  /** Whether a sticker can be tapped and ticked but not moved, as a day's on its week's page. */
  isPinned?: (sticker: Sticker) => boolean;
  page: PageSize;
  /** Where a sticker is drawn, by default its own spot. */
  placeOf?: (sticker: Sticker) => Point;
  /** How far down the page from its top an event's sticker runs, to its end, in points, or null
   *  for its kind's own height, which it's never drawn shorter than. */
  reachOf?: (sticker: Sticker) => number | null;
  /** Called when a sticker is tapped. */
  onSelect: (stickerId: string) => void;
  /** Called when a sticker is let go somewhere else, with its new top-left corner. */
  onMove: (stickerId: string, to: Point) => void;
  /** Called when a task's tick is tapped, with whether its task should now be done. */
  onTick: (sticker: Sticker, done: boolean) => void;
  /** The level a sticker stacks at, as its `zIndex`, by default the page's bottom. */
  levelOf?: (sticker: Sticker) => number;
  /** The level above everything on the page, where a sticker is lifted while it's dragged. */
  top?: number;
}) {
  const oneLine = calendarPageOf(pageId) !== null;
  const today = useToday();
  return stickers.map((sticker) => {
    const ticked = tickedBy(sticker);
    return (
      <StickerView
        key={sticker.id}
        sticker={sticker}
        item={items.get(sticker.itemId)}
        ticked={ticked}
        fixed={isFixed(sticker)}
        pinned={isPinned(sticker)}
        size={stickerSize(sticker.kind, pageId)}
        oneLine={oneLine}
        today={today}
        page={page}
        place={placeOf(sticker)}
        reach={reachOf(sticker)}
        onSelect={() => onSelect(sticker.id)}
        onMove={(to) => onMove(sticker.id, to)}
        onTick={() => onTick(sticker, ticked === null)}
        level={levelOf(sticker)}
        top={top}
      />
    );
  });
}

function StickerView({
  sticker,
  item,
  ticked,
  fixed,
  pinned,
  size,
  oneLine,
  today,
  page,
  place,
  reach,
  onSelect,
  onMove,
  onTick,
  level,
  top,
}: {
  sticker: Sticker;
  item: Item | undefined;
  ticked: string | null;
  fixed: boolean;
  pinned: boolean;
  size: PageSize;
  oneLine: boolean;
  today: string;
  page: PageSize;
  place: Point;
  reach: number | null;
  onSelect: () => void;
  onMove: (to: Point) => void;
  onTick: () => void;
  level: number;
  top: number;
}) {
  const [dragged, setDragged] = useState<Point | null>(null);
  const lifted = useRef(false);
  const to = (by: Point) => keepOnPage({ x: place.x + by.x, y: place.y + by.y }, size, page);
  const drop = () => {
    lifted.current = false;
    setDragged(null);
  };
  const drag = useStickerDrag(
    {
      dragged: (by) => {
        if (fixed || pinned) return;
        if (!lifted.current) feel("lift");
        lifted.current = true;
        setDragged(by);
      },
      dropped: (by) => {
        drop();
        if (!fixed && !pinned) onMove(to(by));
      },
      tapped: () => {
        drop();
        onSelect();
      },
      cancelled: drop,
    },
    item !== undefined,
  );
  const at = dragged ? to(dragged) : { x: place.x, y: place.y };
  const shape = shapes[sticker.kind];
  const look = oneLine ? sizes.sticker.oneLine : sizes.sticker.twoLines;
  const task = sticker.kind === StickerKind.TASK;
  const drawn = { width: size.width, height: Math.max(reach ?? 0, size.height) };
  const zIndex = dragged ? top : level;
  const slip = shape === "slip";
  const lift = useLift(dragged !== null, { turn: slip ? sizes.sticker.slip.turn : 0 });

  return (
    <>
      <Animated.View
        {...drag}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${describeSticker(sticker, item)}${fixed && item ? ", archived" : ""}`}
        accessibilityState={{ disabled: item === undefined }}
        style={[
          styles.sticker,
          { left: at.x, top: at.y, zIndex, ...drawn },
          shape === undefined ? styles.outline : styles[shape],
          shape === undefined ? null : (lift ?? stuck),
          slip && !lift ? styles.slipTurned : null,
        ]}
      >
        {shape === "ticket" ? (
          <TicketCut size={drawn} notch={look.notch} middle={size.height / 2} />
        ) : null}
        {shape === "slip" && item ? <SlipContents item={item} size={size} /> : null}
        {shape && shape !== "slip" && item ? (
          <Contents
            shape={shape}
            item={item}
            ticked={ticked}
            look={look}
            height={size.height}
            oneLine={oneLine}
            today={today}
          />
        ) : null}
        {shape && !item ? (
          <Scribble width={drawn.width} height={drawn.height} colour={colours.faint} />
        ) : null}
      </Animated.View>
      {task && item ? (
        <TickTarget
          title={item.title}
          done={ticked !== null}
          fixed={fixed}
          at={at}
          size={size.height}
          level={zIndex}
          onTick={onTick}
        />
      ) : null}
    </>
  );
}

function Contents({
  shape,
  item,
  ticked,
  look,
  height,
  oneLine,
  today,
}: {
  shape: Exclude<Shape, "slip">;
  item: Item;
  ticked: string | null;
  look: Look;
  height: number;
  oneLine: boolean;
  today: string;
}) {
  const clock = oneLine ? stickerClock(item) : null;
  const struck = ticked === null ? null : [textState.done, { textDecorationColor: ticked }];
  return (
    <View
      style={[
        styles.contents,
        { height, paddingRight: look.end, paddingLeft: shape === "ticket" ? look.end : 0 },
      ]}
    >
      {shape === "label" ? (
        <View style={[styles.start, { width: height }]}>
          <RoundTick size={look.tick} ticked={ticked} />
        </View>
      ) : null}
      <View style={styles.words}>
        <Text style={[text.note, struck]} numberOfLines={1}>
          {clock === null ? null : <Text style={styles.clock}>{clock} </Text>}
          {item.title}
        </Text>
        {oneLine ? null : <SecondLine details={rowDetails(item, { today })} numberOfLines={1} />}
      </View>
    </View>
  );
}

const slip = sizes.sticker.slip;

function SlipContents({ item, size }: { item: Item; size: PageSize }) {
  const page = { width: size.width - 2 * slip.inset, height: slip.page };
  const inside = {
    width: page.width - 2 * lines.hairline,
    height: page.height - 2 * lines.hairline,
  };
  return (
    <View style={[styles.slipContents, { padding: slip.inset, gap: slip.gap }]}>
      <View style={[styles.slipPage, page]}>
        <NoteInSmall noteId={item.id} width={inside.width} height={inside.height} />
      </View>
      <Text style={text.slip} numberOfLines={1}>
        {titleOf(item)}
      </Text>
    </View>
  );
}

function RoundTick({ size, ticked }: { size: number; ticked: string | null }) {
  return (
    <View style={{ width: size, height: size }}>
      <View style={[styles.ring, { width: size, height: size }]} />
      {ticked === null ? null : (
        <View style={styles.tickMark}>
          <Picture picture="tick" size={size} colour={ticked} />
        </View>
      )}
    </View>
  );
}

function TicketCut({ size, notch, middle }: { size: PageSize; notch: number; middle: number }) {
  const halfWidth = size.width / 2 + lines.hairline;
  const toFarCorner =
    Math.hypot(halfWidth, Math.max(middle, size.height - middle)) + lines.hairline;
  const paperAroundNotch = {
    top: middle - toFarCorner,
    width: toFarCorner * 2,
    height: toFarCorner * 2,
    borderRadius: toFarCorner,
    borderWidth: toFarCorner - notch,
  };
  const notchShadow = { top: middle - notch, width: notch * 2, height: notch * 2 };
  return (
    <View style={styles.cut}>
      <View style={[styles.half, { left: 0, width: halfWidth }]}>
        <View style={[styles.ring, styles.paper, paperAroundNotch, { left: -toFarCorner }]} />
        <View style={[styles.notch, notchShadow, { left: -notch }]} />
      </View>
      <View style={[styles.half, { right: 0, width: halfWidth }]}>
        <View
          style={[styles.ring, styles.paper, paperAroundNotch, { left: halfWidth - toFarCorner }]}
        />
        <View style={[styles.notch, notchShadow, { left: halfWidth - notch }]} />
      </View>
    </View>
  );
}

function TickTarget({
  title,
  done,
  fixed,
  at,
  size,
  level,
  onTick,
}: {
  title: string;
  done: boolean;
  fixed: boolean;
  at: Point;
  size: number;
  level: number;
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
      style={[
        styles.tickTarget,
        { left: at.x, top: at.y, width: size, height: size, zIndex: level },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  sticker: { position: "absolute", pointerEvents: "auto" },
  label: { backgroundColor: colours.sticker, borderRadius: radii.round },
  ticket: { borderRadius: radii.sticker },
  slip: { backgroundColor: colours.sticker, borderRadius: radii.paper },
  slipTurned: { transform: [{ rotate: `${sizes.sticker.slip.turn}deg` }] },
  slipContents: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    pointerEvents: "none",
  },
  slipPage: {
    backgroundColor: colours.page,
    borderColor: colours.notebookGuide,
    borderWidth: lines.hairline,
    overflow: "hidden",
  },
  outline: {
    borderRadius: radii.sticker,
    borderColor: colours.faint,
    borderWidth: lines.hairline,
    borderStyle: "dashed",
  },
  cut: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    borderRadius: radii.sticker,
    overflow: "hidden",
    pointerEvents: "none",
  },
  half: { position: "absolute", top: 0, bottom: 0, overflow: "hidden" },
  paper: { position: "absolute", borderColor: colours.sticker },
  notch: { position: "absolute", borderRadius: radii.round, ...notchShade },
  contents: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    pointerEvents: "none",
  },
  start: { alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  ring: {
    borderRadius: radii.round,
    borderWidth: lines.stroke,
    borderColor: colours.faint,
    overflow: "hidden",
  },
  tickMark: { position: "absolute", left: 0, top: 0 },
  words: { flex: 1, minWidth: 0 },
  clock: { ...text.detail, fontSize: text.note.fontSize },
  tickTarget: { position: "absolute", pointerEvents: "auto" },
});
