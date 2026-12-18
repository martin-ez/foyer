import { type Box, calendarPageOf, type PageSize } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Sticker, StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { feel, moveAt, useLift, useReduceMotion } from "../design/motion";
import { Scribble } from "../design/pictures";
import { clipped, notchShade, stuck, text } from "../design/styles";
import { colours, lines, peeling, radii, sizes } from "../design/tokens";
import { NoteInSmall } from "../notebook/note-in-small";
import { titleOf } from "../notebook/notes";
import { useGrowFrom, useOpenFrom } from "../shell/layers";
import { useToday } from "../shell/today";
import type { Carried } from "../sync/live-lane";
import { SecondLine } from "../tasks/list-row";
import { rowDetails } from "../tasks/row-details";
import { RingTick, StruckTitle, type TickInk, useTickInk } from "../tasks/tick-ink";
import { describeSticker, stickerClock } from "./describe-sticker";
import { usePageScale, useShownPart } from "./page-scale";
import { type OffPage, offThePage } from "./peeling";
import { PictureFace } from "./picture-sticker";
import { glidePace } from "./presence-markers";
import type { Point } from "./sheet-camera";
import { useStickerDrag } from "./sticker-drag";
import { keepOnPage, sizeOfSticker, ticksUnderStickers } from "./sticker-layout";
import { useStickerPeel } from "./sticker-peel";

type Shape = "label" | "ticket" | "slip" | "picture";

const shapes: Partial<Record<StickerKind, Shape>> = {
  [StickerKind.TASK]: "label",
  [StickerKind.EVENT]: "ticket",
  [StickerKind.NOTE]: "slip",
  [StickerKind.IMAGE]: "picture",
};

const turns: Partial<Record<Shape, number>> = {
  slip: sizes.sticker.slip.turn,
  picture: sizes.sticker.picture.turn,
};

type Look = (typeof sizes.sticker)["twoLines" | "oneLine"];

/** The stickers on a page, stacked bottom first, in its own points, for a `PageSheet` to hold. A
 *  picture's or one whose item the member sees can be dragged, tapped to open, and ticked if a task
 *  whose checkbox shows; one whose item they can't see is drawn scribbled over, and stays put. */
export function PageStickers({
  pageId,
  stickers,
  items,
  waiting = () => false,
  isOpened = () => false,
  tickedBy,
  isFixed = () => false,
  isPinned = () => false,
  page,
  placeOf = (sticker) => sticker,
  reachOf = () => null,
  onSelect,
  onMove,
  heldOf = () => null,
  arrivingFrom = () => null,
  onTick,
  levelOf = () => 0,
  top = 1,
  carried = noneCarried,
  onCarry = () => {},
  offPage = () => "stays on",
  onPeeled = () => {},
  onSprungBack = () => {},
}: {
  pageId: string;
  stickers: readonly Sticker[];
  items: ReadonlyMap<string, Item>;
  /** Whether a picture's sticker waits to be sent, which only this device shows. */
  waiting?: (sticker: Sticker) => boolean;
  /** Whether a picture's sticker is opened large, which shows it off the page meanwhile. */
  isOpened?: (sticker: Sticker) => boolean;
  /** The colour of whoever ticked the task a sticker shows, on its day on a calendar page, or null
   *  while it's open. */
  tickedBy: (sticker: Sticker) => string | null;
  /** Whether a sticker can only be tapped, not moved or ticked, as one in an archived space. */
  isFixed?: (sticker: Sticker) => boolean;
  /** Whether a sticker can be tapped and ticked but not moved, as a day's on its month's page. */
  isPinned?: (sticker: Sticker) => boolean;
  page: PageSize;
  /** Where a sticker is drawn, by default its own spot. */
  placeOf?: (sticker: Sticker) => Point;
  /** How far down the page from its top an event's sticker runs, to its end, in points, or null
   *  for its kind's own height, which it's never drawn shorter than. */
  reachOf?: (sticker: Sticker) => number | null;
  /** Called when a sticker is tapped, with where its paper lies in the window. */
  onSelect: (stickerId: string, from: Box) => void;
  /** Called when a sticker is let go somewhere else, with its new top-left corner. */
  onMove: (stickerId: string, to: Point) => void;
  /** Where a sticker let go waits, lifted, while its move is asked about, or null. Once it's not,
   *  a sticker still on the page glides back to its place. */
  heldOf?: (sticker: Sticker) => Point | null;
  /** Where a sticker comes from as it's placed, gliding to its place, such as the spot a sticker
   *  moved to another day was let go at, or null. */
  arrivingFrom?: (sticker: Sticker) => Point | null;
  /** Called when a task's tick is tapped, with whether its task should now be done. */
  onTick: (sticker: Sticker, done: boolean) => void;
  /** The level a sticker stacks at, as its `zIndex`, by default the page's bottom. */
  levelOf?: (sticker: Sticker) => number;
  /** The level above everything on the page, where a sticker is lifted while it's dragged. */
  top?: number;
  /** The stickers others on the page are carrying, by sticker. */
  carried?: ReadonlyMap<string, Carried>;
  /** Called with a sticker and where it's carried from, in the page's points, as it's taken to be
   *  moved and as it moves, and with null for where once it's let go. */
  onCarry?: (stickerId: string, at: Point | null) => void;
  /** What letting go of a sticker off the page does: by default it stays on, within the page. */
  offPage?: (sticker: Sticker) => OffPage;
  /** Called once a sticker that peels has peeled away, let go off the page, to take it off. */
  onPeeled?: (sticker: Sticker) => void;
  /** Called as a sticker that springs back goes back to its place, let go off the page. */
  onSprungBack?: (sticker: Sticker) => void;
}) {
  const [stuckBefore] = useState(() => new Set(stickers.map(({ id }) => id)));
  const calendar = calendarPageOf(pageId);
  const oneLine = calendar !== null;
  const upAndDown = calendar?.kind === "day";
  const today = useToday();
  const under = oneLine
    ? ticksUnderStickers(
        stickers.map((sticker) => ({
          id: sticker.id,
          kind: sticker.kind,
          at: placeOf(sticker),
          size: sizeOfSticker(sticker, pageId, waiting(sticker)),
          reach: reachOf(sticker),
          level: levelOf(sticker),
        })),
        sizes.sticker.oneLine.tick,
      )
    : null;
  return stickers.map((sticker) => {
    const ticked = tickedBy(sticker);
    return (
      <StickerView
        key={sticker.id}
        sticker={sticker}
        item={items.get(sticker.itemId)}
        waiting={waiting(sticker)}
        lands={waiting(sticker) && !stuckBefore.has(sticker.id)}
        opened={isOpened(sticker)}
        ticked={ticked}
        fixed={isFixed(sticker)}
        pinned={isPinned(sticker)}
        tickable={!under?.has(sticker.id)}
        size={sizeOfSticker(sticker, pageId, waiting(sticker))}
        oneLine={oneLine}
        today={today}
        page={page}
        place={placeOf(sticker)}
        reach={reachOf(sticker)}
        onSelect={(from) => onSelect(sticker.id, from)}
        onMove={(to) => onMove(sticker.id, to)}
        held={heldOf(sticker)}
        arrivingFrom={arrivingFrom(sticker)}
        onTick={() => onTick(sticker, ticked === null)}
        level={levelOf(sticker)}
        top={top}
        carried={carried.get(sticker.id)}
        upAndDown={upAndDown}
        onCarry={(at) => onCarry(sticker.id, at)}
        offPage={offPage(sticker)}
        onPeeled={() => onPeeled(sticker)}
        onSprungBack={() => onSprungBack(sticker)}
      />
    );
  });
}

const noneCarried: ReadonlyMap<string, Carried> = new Map();

function StickerView({
  sticker,
  item,
  waiting,
  lands,
  opened,
  ticked,
  fixed,
  pinned,
  tickable,
  size,
  oneLine,
  today,
  page,
  place,
  reach,
  onSelect,
  onMove,
  held,
  arrivingFrom,
  onTick,
  level,
  top,
  carried,
  upAndDown,
  onCarry,
  offPage,
  onPeeled,
  onSprungBack,
}: {
  sticker: Sticker;
  item: Item | undefined;
  waiting: boolean;
  lands: boolean;
  opened: boolean;
  ticked: string | null;
  fixed: boolean;
  pinned: boolean;
  tickable: boolean;
  size: PageSize;
  oneLine: boolean;
  today: string;
  page: PageSize;
  place: Point;
  reach: number | null;
  onSelect: (from: Box) => void;
  onMove: (to: Point) => void;
  held: Point | null;
  arrivingFrom: Point | null;
  onTick: () => void;
  level: number;
  top: number;
  carried: Carried | undefined;
  upAndDown: boolean;
  onCarry: (at: Point | null) => void;
  offPage: OffPage;
  onPeeled: () => void;
  onSprungBack: () => void;
}) {
  const [dragged, setDragged] = useState<Point | null>(null);
  const [pressed, setPressed] = useState(false);
  const [pressing, setPressing] = useState(false);
  const ink = useTickInk(ticked);
  const key = useId();
  const growFrom = useGrowFrom();
  const openFromHere = useOpenFrom(key);
  const scale = usePageScale();
  const shownPart = useShownPart();
  const peel = useStickerPeel();
  const [off, setOff] = useState(false);
  const shape = shapes[sticker.kind];
  const picture = shape === "picture";
  const shows = item !== undefined || picture;
  const leaves = offPage !== "stays on" && !fixed && !pinned;
  const drawn = { width: size.width, height: Math.max(reach ?? 0, size.height) };
  const to = (by: Point) => keepOnPage({ x: place.x + by.x, y: place.y + by.y }, size, page);
  const grabbed = useRef<Point | null>(null);
  const isOff = (by: Point) => {
    const grab = grabbed.current;
    if (!leaves || !grab) return false;
    const finger = { x: place.x + grab.x + by.x, y: place.y + grab.y + by.y };
    return offThePage(finger, page, shownPart(), peeling.edge / scale());
  };
  const showOff = (now: boolean) => {
    if (now === off) return;
    setOff(now);
    if (offPage !== "peels") return;
    if (now) feel("cross");
    peel.off(now);
  };
  const carryTo = (by: Point) => {
    const grab = grabbed.current;
    if (!grab) return;
    const at = { x: place.x + grab.x + by.x, y: place.y + grab.y + by.y };
    onCarry({
      x: Math.min(Math.max(at.x, 0), page.width),
      y: Math.min(Math.max(at.y, 0), page.height),
    });
  };
  const drop = () => {
    setDragged(null);
    setOff(false);
    setPressed(false);
    if (grabbed.current) onCarry(null);
    grabbed.current = null;
  };
  const peelAway = () => {
    if (grabbed.current) onCarry(null);
    grabbed.current = null;
    feel("land");
    peel.away(() => {
      onPeeled();
      drop();
    });
  };
  const heldBefore = useRef(held);
  useLayoutEffect(() => {
    const was = heldBefore.current;
    heldBefore.current = held;
    if (was && !held) peel.home({ x: was.x - place.x, y: was.y - place.y });
  });
  const arrival = useRef(
    arrivingFrom && { x: arrivingFrom.x - place.x, y: arrivingFrom.y - place.y },
  );
  const goHome = useRef(peel.home);
  goHome.current = peel.home;
  useLayoutEffect(() => {
    if (arrival.current) goHome.current(arrival.current);
  }, []);
  const letGoOnLeaving = useRef(onCarry);
  letGoOnLeaving.current = onCarry;
  useEffect(
    () => () => {
      if (grabbed.current) letGoOnLeaving.current(null);
    },
    [],
  );
  const carriedBy = useCarriedBy(
    dragged ? undefined : carried,
    place,
    (at) => keepOnPage(at, size, page),
    upAndDown,
  );
  const drag = useStickerDrag(
    {
      lifted: (grab) => {
        setPressed(true);
        if (fixed || pinned) return;
        feel("lift");
        grabbed.current = grab;
        carryTo({ x: 0, y: 0 });
      },
      dragged: (by) => {
        if (fixed || pinned) {
          setPressed(false);
          return;
        }
        showOff(isOff(by));
        setDragged(by);
        carryTo(by);
      },
      dropped: (by) => {
        if (leaves && isOff(by)) {
          if (offPage === "peels") {
            setDragged(by);
            peelAway();
            return;
          }
          peel.home(by);
          onSprungBack();
        } else if (!fixed && !pinned) onMove(to(by));
        carryTo(by);
        drop();
      },
      tapped: (corner) => {
        drop();
        const shown = scale();
        const box = { width: drawn.width * shown, height: drawn.height * shown };
        if (!picture) growFrom({ box: { left: corner.x, top: corner.y, ...box }, key });
        onSelect({ x: corner.x, y: corner.y, ...box });
      },
      cancelled: drop,
    },
    shows,
    "once held",
  );
  const at = dragged
    ? off
      ? { x: place.x + dragged.x, y: place.y + dragged.y }
      : to(dragged)
    : (held ?? carriedBy.base);
  const look = oneLine ? sizes.sticker.oneLine : sizes.sticker.twoLines;
  const task = sticker.kind === StickerKind.TASK;
  const ticks = task && item !== undefined && tickable;
  const said = [
    describeSticker(sticker, item),
    ...(picture && waiting ? ["waiting to send"] : []),
    ...(task && item && !tickable && ticked !== null ? ["done"] : []),
    ...(fixed && item ? ["archived"] : []),
  ].join(", ");
  const zIndex = dragged || held || carriedBy.moved ? top : level;
  const turn = shape === undefined ? undefined : turns[shape];
  const lift = useLift(
    dragged !== null || held !== null || pressed || openFromHere || carriedBy.lifted,
    {
      turn: turn ?? 0,
    },
  );
  const turned = turn === undefined ? [] : [{ rotate: `${turn}deg` }];
  const liftOrTurn = shape === undefined ? [] : (lift?.transform ?? turned);
  const moved = carriedBy.moved ?? peel.look.moved;
  const peels = offPage === "peels" && leaves && shows;
  return (
    <>
      <Animated.View
        {...drag}
        accessible
        accessibilityRole="button"
        accessibilityLabel={said}
        accessibilityState={{ disabled: !shows }}
        accessibilityActions={peels ? takeOffActions : undefined}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === takeOff && peels) peelAway();
        }}
        style={[
          styles.sticker,
          { left: at.x, top: at.y, zIndex, ...drawn },
          shape === undefined ? styles.outline : styles[shape],
          shape === undefined ? null : (lift ?? stuck),
          turn !== undefined && !lift ? { transform: turned } : null,
          moved || peel.look.shrunk.length > 0
            ? { transform: [...(moved ?? []), ...liftOrTurn, ...peel.look.shrunk] }
            : null,
          peel.look.opacity ? { opacity: peel.look.opacity } : null,
          opened ? styles.opened : null,
        ]}
      >
        {shape === "ticket" ? (
          <TicketCut size={drawn} notch={look.notch} middle={size.height / 2} />
        ) : null}
        {shape === "slip" && item ? <SlipContents item={item} size={size} /> : null}
        {picture ? <PictureFace sticker={sticker} waiting={waiting} lands={lands} /> : null}
        {(shape === "label" || shape === "ticket") && item ? (
          <Contents
            shape={shape}
            item={item}
            ink={ink}
            pressing={pressing}
            look={look}
            height={size.height}
            oneLine={oneLine}
            today={today}
          />
        ) : null}
        {shape && !shows ? (
          <Scribble width={drawn.width} height={drawn.height} colour={colours.faint} />
        ) : null}
      </Animated.View>
      {ticks ? (
        <TickTarget
          title={item.title}
          done={ticked !== null}
          fixed={fixed}
          at={at}
          size={size.height}
          level={zIndex}
          onPressing={setPressing}
          onTick={onTick}
        />
      ) : null}
    </>
  );
}

function useCarriedBy(
  carried: Carried | undefined,
  place: Point,
  keep: (at: Point) => Point,
  upAndDown: boolean,
): {
  base: Point;
  lifted: boolean;
  moved: ReturnType<Animated.ValueXY["getTranslateTransform"]> | null;
} {
  const reduce = useReduceMotion();
  const [taken, setTaken] = useState<{ from: Point; letGo: boolean } | null>(null);
  if (carried && (!taken || (taken.letGo && !carried.letGo))) {
    setTaken({ from: { x: place.x, y: place.y }, letGo: carried.letGo });
  } else if (carried && taken && taken.letGo !== carried.letGo) {
    setTaken({ ...taken, letGo: carried.letGo });
  } else if (!carried && taken) setTaken(null);
  const from = carried && taken ? taken.from : place;
  const shown = carried
    ? keep({ x: from.x + (upAndDown ? 0 : carried.by.x), y: from.y + carried.by.y })
    : place;
  const moved = place.x !== from.x || place.y !== from.y;
  const stays = shown.x === from.x && shown.y === from.y;
  const settled = !carried || (carried.letGo && (moved || stays));
  const base = settled ? place : from;
  const target = settled ? { x: 0, y: 0 } : { x: shown.x - base.x, y: shown.y - base.y };
  const [offset] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const [active, setActive] = useState(false);
  if (!settled && !active) setActive(true);
  const last = useRef({ base, target, settled });
  useLayoutEffect(() => {
    const was = last.current;
    last.current = { base, target, settled };
    if (was.settled || (was.base.x === base.x && was.base.y === base.y)) return;
    offset.setValue({
      x: was.target.x + was.base.x - base.x,
      y: was.target.y + was.base.y - base.y,
    });
  });
  useEffect(() => {
    if (!active) return;
    const to = { x: target.x, y: target.y };
    if (reduce) {
      offset.setValue(to);
      if (settled) setActive(false);
      return;
    }
    const glide = moveAt(offset, to, glidePace, false);
    glide.start(({ finished }) => {
      if (finished && settled) setActive(false);
    });
    return () => glide.stop();
  }, [offset, active, target.x, target.y, settled, reduce]);
  return {
    base,
    lifted: active && !settled,
    moved: active ? offset.getTranslateTransform() : null,
  };
}

function Contents({
  shape,
  item,
  ink,
  pressing,
  look,
  height,
  oneLine,
  today,
}: {
  shape: Exclude<Shape, "slip">;
  item: Item;
  ink: TickInk;
  pressing: boolean;
  look: Look;
  height: number;
  oneLine: boolean;
  today: string;
}) {
  const clock = oneLine ? stickerClock(item) : null;
  return (
    <View
      style={[
        styles.contents,
        { height, paddingRight: look.end, paddingLeft: shape === "ticket" ? look.end : 0 },
      ]}
    >
      {shape === "label" ? (
        <View style={[styles.start, { width: height }]}>
          <RingTick size={look.tick} line={lines.stroke} ink={ink} pressed={pressing} />
        </View>
      ) : null}
      <View style={styles.words}>
        <StruckTitle text={item.title} look={text.note} ink={ink} numberOfLines={1}>
          {clock === null ? null : <Text style={styles.clock}>{clock} </Text>}
          {item.title}
        </StruckTitle>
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
  onPressing,
  onTick,
}: {
  title: string;
  done: boolean;
  fixed: boolean;
  at: Point;
  size: number;
  level: number;
  onPressing: (pressing: boolean) => void;
  onTick: () => void;
}) {
  const press = useStickerDrag(
    {
      pressed: () => onPressing(true),
      dragged: () => {},
      dropped: () => onPressing(false),
      tapped: () => {
        onPressing(false);
        onTick();
      },
      cancelled: () => onPressing(false),
    },
    !fixed,
    "never",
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

const takeOff = "takeOff";
const takeOffActions = [{ name: takeOff, label: "Take off this page" }];

const styles = StyleSheet.create({
  sticker: { position: "absolute", pointerEvents: "auto" },
  label: { backgroundColor: colours.sticker, borderRadius: radii.round },
  ticket: { borderRadius: radii.sticker },
  slip: { backgroundColor: colours.sticker, borderRadius: radii.paper },
  picture: { backgroundColor: colours.sticker, borderRadius: radii.paper },
  opened: { opacity: 0 },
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
    ...clipped,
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
    ...clipped,
    pointerEvents: "none",
  },
  half: { position: "absolute", top: 0, bottom: 0, ...clipped },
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
    ...clipped,
  },
  words: { flex: 1, minWidth: 0 },
  clock: { ...text.detail, fontSize: text.note.fontSize },
  tickTarget: { position: "absolute", pointerEvents: "auto" },
});
