import { calendarPageOf, type PageSize } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Sticker, StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { NotePicture, Picture, Scribble } from "../design/pictures";
import { lifted, notchShade, stuck, text, textState } from "../design/styles";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";
import { SecondLine } from "../tasks/list-row";
import { rowDetails } from "../tasks/row-details";
import { localToday } from "./calendar-date";
import { describeSticker, stickerClock } from "./describe-sticker";
import type { Point } from "./sheet-camera";
import { useStickerDrag } from "./sticker-drag";
import { keepOnPage, stickerSize } from "./sticker-layout";

/** How a sticker of each kind is cut: a task's label with round ends, an event's ticket with
 *  notched sides, and a note's slip of paper. */
type Shape = "label" | "ticket" | "slip";

const shapes: Partial<Record<StickerKind, Shape>> = {
  [StickerKind.TASK]: "label",
  [StickerKind.EVENT]: "ticket",
  [StickerKind.NOTE]: "slip",
};

/** How a sticker is drawn: one line tall on a calendar page, and with a second line elsewhere. */
type Look = (typeof sizes.sticker)[keyof typeof sizes.sticker];

/** The stickers on a page, stacked bottom first, in its own points, for a `PageSheet` to hold. One
 *  whose item the member sees can be dragged and tapped, and a task's ticked; one whose item they
 *  can't see is drawn in its spot and shape, its contents scribbled over, and stays put. */
export function PageStickers({
  pageId,
  stickers,
  items,
  tickedBy,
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
  /** The colour of whoever ticked the task a sticker shows, on its day on a calendar page, or null
   *  while it's open. */
  tickedBy: (sticker: Sticker) => string | null;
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
  /** Called when a task's tick is tapped, with whether its task should now be done. */
  onTick: (sticker: Sticker, done: boolean) => void;
}) {
  const oneLine = calendarPageOf(pageId) !== null;
  const today = localToday();
  return stickers.map((sticker) => {
    const ticked = tickedBy(sticker);
    return (
      <StickerView
        key={sticker.id}
        sticker={sticker}
        item={items.get(sticker.itemId)}
        ticked={ticked}
        fixed={isFixed(sticker)}
        size={stickerSize(sticker.kind, pageId)}
        oneLine={oneLine}
        today={today}
        page={page}
        place={placeOf(sticker)}
        reach={reachOf(sticker)}
        onSelect={() => onSelect(sticker.id)}
        onMove={(to) => onMove(sticker.id, to)}
        onTick={() => onTick(sticker, ticked === null)}
      />
    );
  });
}

function StickerView({
  sticker,
  item,
  ticked,
  fixed,
  size,
  oneLine,
  today,
  page,
  place,
  reach,
  onSelect,
  onMove,
  onTick,
}: {
  sticker: Sticker;
  item: Item | undefined;
  ticked: string | null;
  fixed: boolean;
  size: PageSize;
  oneLine: boolean;
  today: string;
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
  const shape = shapes[sticker.kind];
  const look = oneLine ? sizes.sticker.oneLine : sizes.sticker.twoLines;
  const task = sticker.kind === StickerKind.TASK;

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
          shape === undefined ? styles.outline : styles[shape],
          shape === undefined ? null : dragged ? lifted : stuck,
          dragged ? styles.held : null,
        ]}
      >
        {shape === "ticket" ? <TicketCut size={size} notch={look.notch} /> : null}
        {shape && item ? (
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
          <Scribble width={size.width} height={size.height} colour={colours.faint} />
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
        <TickTarget
          title={item.title}
          done={ticked !== null}
          fixed={fixed}
          at={at}
          size={size.height}
          lifted={dragged !== null}
          onTick={onTick}
        />
      ) : null}
    </>
  );
}

/** What a sticker whose item the member sees shows: a task's round tick, or a note's page, at its
 *  start, then its title, cut short to one line, and under it its second line; on a calendar page,
 *  one line with the time first. */
function Contents({
  shape,
  item,
  ticked,
  look,
  height,
  oneLine,
  today,
}: {
  shape: Shape;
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
        { paddingRight: look.end, paddingLeft: shape === "ticket" ? look.end : 0 },
      ]}
    >
      {shape === "ticket" ? null : (
        <View style={[styles.start, { width: height }]}>
          {shape === "label" ? (
            <RoundTick size={look.tick} ticked={ticked} />
          ) : (
            <NotePicture size={look.tick} />
          )}
        </View>
      )}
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

/** A task's round tick on its sticker, ticked in `ticked`, the colour of whoever ticked it. */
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

/** An event's ticket: the sticker's paper with a notch `notch` deep in the middle of each side.
 *  Each half is a ring around its notch, clipped to the half, so the page shows through, shaded
 *  where the ticket's edge casts its shadow into the notch. */
function TicketCut({ size, notch }: { size: PageSize; notch: number }) {
  const half = size.width / 2 + lines.hairline;
  const outer = Math.hypot(half, size.height / 2) + lines.hairline;
  const ring = {
    top: size.height / 2 - outer,
    width: outer * 2,
    height: outer * 2,
    borderRadius: outer,
    borderWidth: outer - notch,
  };
  const shade = { top: size.height / 2 - notch, width: notch * 2, height: notch * 2 };
  return (
    <View style={styles.cut}>
      <View style={[styles.half, { left: 0, width: half }]}>
        <View style={[styles.ring, styles.paper, ring, { left: -outer }]} />
        <View style={[styles.notch, shade, { left: -notch }]} />
      </View>
      <View style={[styles.half, { right: 0, width: half }]}>
        <View style={[styles.ring, styles.paper, ring, { left: half - outer }]} />
        <View style={[styles.notch, shade, { left: half - notch }]} />
      </View>
    </View>
  );
}

/** Where a task's sticker is ticked: its round end, over the tick drawn on it. */
function TickTarget({
  title,
  done,
  fixed,
  at,
  size,
  lifted: held,
  onTick,
}: {
  title: string;
  done: boolean;
  fixed: boolean;
  at: Point;
  size: number;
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
      style={[
        styles.tickTarget,
        { left: at.x, top: at.y, width: size, height: size },
        held ? styles.aboveLifted : null,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  sticker: { position: "absolute", pointerEvents: "auto" },
  label: { backgroundColor: colours.sticker, borderRadius: radii.round },
  ticket: { borderRadius: radii.sticker },
  slip: { backgroundColor: colours.sticker, borderRadius: radii.sticker },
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
    bottom: 0,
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
  held: { zIndex: 1 },
  aboveLifted: { zIndex: 2 },
  reach: {
    position: "absolute",
    width: spacing.extraSmall,
    borderRadius: radii.round,
    backgroundColor: colours.blue,
    pointerEvents: "none",
  },
  tickTarget: { position: "absolute", pointerEvents: "auto" },
});
