import type { PageSize } from "@foyer/shared";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, type LayoutChangeEvent, StyleSheet, View, type ViewStyle } from "react-native";
import { Canvas, Group } from "react-native-skia";
import { letGo, reducingMotion } from "../design/motion";
import { clipped } from "../design/styles";
import { colours, pageZoom, sizes } from "../design/tokens";
import { DeskDrawing } from "./desk-drawing";
import { InkSnapshots } from "./ink-snapshots";
import type { Bound, Ruling } from "./page-drawing";
import { usePageFitting } from "./page-fit";
import { PageScale, SheetRoom, SheetScale } from "./page-scale";
import { swipeAfterPoints } from "./page-turn";
import { LeafComingBack, TurningLeaf, UnderTheLeaf, usePageTurning } from "./page-turning";
import {
  changesPaper,
  type PaperWay,
  paperWayOf,
  usePaperChange,
  widthsBetweenPapers,
} from "./paper-change";
import { pullAfterPoints, usePaperPull } from "./paper-pull";
import { type PenListener, type PenPoint, type PenSheet, PenSheetContext } from "./pen-sheet";
import {
  atTop,
  type Camera,
  type Desk,
  type Fit,
  fitsAcross,
  openingCamera,
  type Point,
  panCamera,
  pointOnPage,
  resizeCamera,
  roomBeside,
  type Size,
  spreadCamera,
  spreadSlop,
  zoomCamera,
  zoomFreely,
  zoomSpread,
} from "./sheet-camera";
import type { DrawnLayer } from "./stacking";
import { tapSlop } from "./sticker-drag";
import { useWriting } from "./writing";

/** A page on the desk, drawn by Skia, fitted as its layout asks. Pinching, or ctrl and scrolling,
 *  zooms it, or from its fitted size moves between papers where its view lets it. Dragging or
 *  scrolling moves it, down from its top pulls off a paper it lies on, and a still click taps. A
 *  pen writes on it, through `pencil`, unless that lets it move the page as a finger does. */
export function PageSheet({
  size,
  ruling,
  bound,
  label,
  onPoint,
  onTap,
  children,
  layers = noLayers,
  pencil,
  around,
  controls,
}: {
  size: PageSize;
  /** What's printed on the page, such as a calendar's grid. */
  ruling?: Ruling;
  /** How the page lies open in its notebook, when it's a notebook's. */
  bound?: Bound;
  label: string;
  /** Called as the pointer moves over the page, in points from its top-left corner. */
  onPoint?: (at: Point) => void;
  /** Called when the page itself is clicked or tapped, rather than something on it, in points from
   *  its top-left corner. */
  onTap?: (at: Point) => void;
  /** Views above the page, laid out in its own points. Only those that ask for the pointer, such
   *  as stickers, take it. Those with a `zIndex` stack with `layers` by it. */
  children?: ReactNode;
  /** Skia elements drawn on the page above what's printed on it, in its own points, each layer in
   *  a canvas stacked among `children` at its level, drawn again only when given a new element and
   *  shown from pictures of it while the page moves and zooms, unless it's `live`. */
  layers?: readonly DrawnLayer[];
  /** Views over the whole page, unturned with it, that hear a pen on it through `usePenSheet` and
   *  take the touches they ask for, such as a pen's tools: a pen touching them, or what the page
   *  holds in `controls`, doesn't write. */
  pencil?: ReactNode;
  /** Views a view draws around the page and over it rather than on it, such as the hours beside a
   *  day and the line of now, laid out in the page's points, sized for the screen by
   *  `useSheetScale`. They take no touches. */
  around?: ReactNode;
  /** Controls laid over the page, above everything on it, such as its paper button: laid out in
   *  its points and sized for the screen by `useSheetScale`, as `around` is, and taking the touches
   *  they ask for before the page does. */
  controls?: ReactNode;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const keepHost = useCallback((view: unknown) => setHost(view as HTMLElement | null), []);
  const [controlsHost, setControlsHost] = useState<HTMLElement | null>(null);
  const keepControls = useCallback(
    (view: unknown) => setControlsHost(view as HTMLElement | null),
    [],
  );
  const [pencilHost, setPencilHost] = useState<HTMLElement | null>(null);
  const keepPencil = useCallback((view: unknown) => setPencilHost(view as HTMLElement | null), []);
  useEffect(() => {
    const hosts = [controlsHost, pencilHost].filter((host) => host !== null);
    const keep = (event: PointerEvent) => event.stopPropagation();
    for (const host of hosts) host.addEventListener("pointerdown", keep);
    return () => {
      for (const host of hosts) host.removeEventListener("pointerdown", keep);
    };
  }, [controlsHost, pencilHost]);
  const overPage = useRef<(target: EventTarget | null) => boolean>(() => false);
  overPage.current = (target) =>
    target instanceof Node &&
    ((controlsHost?.contains(target) ?? false) || (pencilHost?.contains(target) ?? false));
  const penListener = useRef<PenListener | null>(null);
  const listen = useCallback((listener: PenListener) => {
    penListener.current = listener;
    return () => {
      if (penListener.current === listener) penListener.current = null;
    };
  }, []);
  const page = useRef(size);
  page.current = size;
  const pull = usePaperPull();
  const pulling = useRef(pull);
  pulling.current = pull;
  const pointing = useRef<((at: Point) => void) | undefined>(undefined);
  const tapping = useRef<((at: Point) => void) | undefined>(undefined);
  const [held, setHeld] = useState(false);
  const { fit, aside, across, down, from, margin, onFitted, spread } = usePageFitting();
  const spreading = useRef(spread);
  spreading.current = spread;
  const writing = useWriting();
  const latestWriting = useRef(writing);
  latestWriting.current = writing;
  const turning = usePageTurning();
  const latestTurning = useRef(turning);
  latestTurning.current = turning;
  const change = usePaperChange();
  const changing = useRef(change);
  changing.current = change;
  const [freed, setFreed] = useState(false);
  const between = useRef<PaperWay | null>(null);
  const decides = useRef(false);
  const focus = useRef<Point>({ x: 0, y: 0 });
  const back = useRef<Animated.CompositeAnimation | null>(null);
  const placing = { fit, aside, across, down, from, margin };
  const fitting = useRef(placing);
  fitting.current = placing;
  const [desk, setDesk] = useState<{ view: Desk; camera: Camera; fit: Fit }>({
    view: { width: 0, height: 0, aside, across, down, from, margin },
    camera: { x: 0, y: 0, scale: 0 },
    fit,
  });

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const { aside, across, down, from, margin } = fitting.current;
    const view = { width, height, aside, across, down, from, margin };
    setDesk((before) => ({
      view,
      camera: spreading.current
        ? before.camera
        : fitsAs(before, fitting.current)
          ? resizeCamera(before.camera, before.view, view, page.current, before.fit)
          : openingCamera(view, page.current, fitting.current.fit),
      fit: fitting.current.fit,
    }));
  };
  useEffect(() => {
    setDesk((before) => {
      const placing = { fit, aside, across, down, from, margin };
      if (spreading.current) {
        const view = { ...before.view, aside, across, down, from, margin };
        return { ...before, view };
      }
      if (fitsAs(before, placing)) return before;
      const view = { ...before.view, aside, across, down, from, margin };
      return { view, camera: openingCamera(view, page.current, fit), fit };
    });
  }, [fit, aside, across, down, from, margin]);
  const shownDesk = useRef(desk.view);
  shownDesk.current = desk.view;
  const opening = openingCamera({ ...desk.view, aside, across, down, from, margin }, size, fit);
  const fittedWidth = size.width * opening.scale;
  useEffect(() => {
    if (fittedWidth > 0) {
      onFitted?.({
        width: fittedWidth,
        left: opening.x,
        top: opening.y,
        deskHeight: desk.view.height,
      });
    }
  }, [fittedWidth, opening.x, opening.y, desk.view.height, onFitted]);

  useEffect(() => {
    if (!host) return;
    const fittedNow = () => {
      const spread = spreading.current;
      if (spread) return spread.byLayout && spread.width <= spread.smallest + spreadSlop;
      const scale = shown.current.scale - openingNow.current.scale;
      return Math.abs(scale) * page.current.width <= spreadSlop;
    };
    const settleBack = () => {
      const from = shown.current;
      const to = openingNow.current;
      const rest = () => {
        back.current = null;
        between.current = null;
        shown.current = to;
        setDesk((before) => ({ ...before, camera: to }));
        setFreed(false);
      };
      if (reducingMotion()) {
        rest();
        return;
      }
      const moving = new Animated.Value(0);
      moving.addListener(({ value }) => {
        const along = (a: number, b: number) => a + (b - a) * value;
        const camera = {
          x: along(from.x, to.x),
          y: along(from.y, to.y),
          scale: along(from.scale, to.scale),
        };
        shown.current = camera;
        setDesk((before) => ({ ...before, camera }));
      });
      const animation = letGo(moving, 1, 0, false);
      back.current = animation;
      animation.start(({ finished }) => {
        moving.removeAllListeners();
        if (finished) rest();
      });
    };
    const changePaper = (way: PaperWay) => {
      const change = changing.current;
      const camera = shown.current;
      const size = page.current;
      const width = size.width * camera.scale;
      if (change && changesPaper(way, size.width * openingNow.current.scale, width)) {
        const box = host.getBoundingClientRect();
        const onScreen = {
          x: box.left + camera.x,
          y: box.top + camera.y,
          width,
          height: size.height * camera.scale,
        };
        const moved =
          way === "gather"
            ? change.gather(onScreen)
            : change.open(pointOnPage(camera, focus.current), onScreen);
        if (moved) return;
      }
      settleBack();
    };
    const hearPen = (
      phase: "down" | "move" | "up" | "cancel",
      points: readonly PenPoint[],
      erasing = false,
    ) => {
      const camera = shown.current;
      const onPage = points.map((point) => ({ ...point, ...pointOnPage(camera, point) }));
      return (
        penListener.current?.({ phase, points: onPage, erasing, zoom: camera.scale || 1 }) ?? false
      );
    };
    return followGestures(host, {
      pen: {
        down: (target, point, erasing) =>
          !overPage.current(target) && hearPen("down", [point], erasing),
        move: (points) => hearPen("move", points),
        up: (points) => hearPen("up", points),
        cancel: () => hearPen("cancel", []),
      },
      pinches: () => {
        back.current?.stop();
        back.current = null;
        if (between.current) return;
        decides.current = changing.current !== null && fittedNow();
      },
      zoom: (factor, at, pan) => {
        const change = changing.current;
        if (decides.current && change && !between.current) {
          const way = paperWayOf(change, factor);
          if (way === null) return;
          decides.current = false;
          if (way !== "zoom") {
            between.current = way;
            setFreed(true);
          }
        }
        const way = between.current;
        if (way) {
          const size = page.current.width;
          const widths = widthsBetweenPapers(way, size * openingNow.current.scale);
          const camera = zoomFreely(
            shown.current,
            factor,
            at,
            pan,
            widths.smallest / size,
            widths.largest / size,
          );
          focus.current = { x: at.x + pan.x, y: at.y + pan.y };
          shown.current = camera;
          setDesk((before) => ({ ...before, camera }));
          return;
        }
        const spread = spreading.current;
        if (!spread) {
          setDesk((before) => ({
            ...before,
            camera: zoomCamera(before.camera, before.view, page.current, factor, at, pan),
          }));
          return;
        }
        const zoomed = zoomSpread(
          shown.current,
          shownDesk.current,
          page.current,
          factor,
          at,
          pan,
          spread,
        );
        shown.current = zoomed.camera;
        setDesk((before) => ({ ...before, camera: zoomed.camera }));
        spread.onWidth(zoomed.width);
      },
      pan: (by) => {
        if (between.current) return;
        const spread = spreading.current;
        if (!spread) {
          setDesk((before) => ({
            ...before,
            camera: panCamera(before.camera, before.view, page.current, by),
          }));
          return;
        }
        const from = shown.current;
        const camera = spreadCamera(
          { ...from, x: from.x + by.x, y: from.y + by.y },
          shownDesk.current,
          page.current,
          page.current.width * from.scale,
          spread,
        );
        shown.current = camera;
        setDesk((before) => ({ ...before, camera }));
      },
      point: (at) => pointing.current?.(at),
      tap: (at) => tapping.current?.(at),
      doubleTaps: () => spreading.current !== undefined,
      doubleTap: () => spreading.current?.onDoubleTap(),
      letGo: () => {
        decides.current = false;
        const way = between.current;
        if (way) changePaper(way);
        else spreading.current?.onLetGo();
      },
      catch: () => {
        back.current?.stop();
        back.current = null;
        spreading.current?.onCatch();
      },
      hold: setHeld,
      pull: {
        starts: () =>
          pulling.current !== null && atTop(shown.current, shownDesk.current, page.current),
        hold: (dy, time, since) => pulling.current?.hold(dy, time, since),
        follow: (dy, time) => pulling.current?.follow(dy, time),
        letGo: (time) => pulling.current?.letGo(time),
      },
      swipe: {
        turns: (at) => {
          if (latestTurning.current?.swipes !== true) return false;
          const fromEdge =
            at.x <= sizes.edgeSwipe || at.x >= shownDesk.current.width - sizes.edgeSwipe;
          if (latestWriting.current?.writing()) return fromEdge;
          return fromEdge || fitsAcross(shownDesk.current, page.current, shown.current.scale);
        },
        catches: () => latestTurning.current?.swipes === true && latestTurning.current.catches(),
        hold: (dx, time, since) =>
          latestTurning.current?.hold(page.current.width * shown.current.scale, dx, time, since),
        follow: (dx, time) => latestTurning.current?.follow(dx, time),
        letGo: (time) => latestTurning.current?.letGo(time),
      },
    });
  }, [host]);

  const openingNow = useRef(opening);
  openingNow.current = opening;
  useEffect(() => () => back.current?.stop(), []);
  const placed = freed
    ? desk.camera.scale > 0
      ? desk.camera
      : opening
    : spread
      ? spreadCamera(
          desk.camera.scale > 0 ? desk.camera : opening,
          { ...desk.view, aside, margin },
          size,
          spread.width > spread.smallest + spreadSlop ? spread.width : size.width * opening.scale,
          spread,
        )
      : desk.camera.scale > 0 && fitsAs(desk, placing)
        ? desk.camera
        : opening;
  const camera = useMemo(
    () => ({ x: placed.x, y: placed.y, scale: placed.scale }),
    [placed.x, placed.y, placed.scale],
  );
  const shown = useRef(camera);
  shown.current = camera;
  const scale = useCallback(() => shown.current.scale || 1, []);
  const onThePage = (at: Point, then?: (onPage: Point) => void) => {
    const onPage = pointOnPage(camera, at);
    const { width, height } = page.current;
    if (onPage.x >= 0 && onPage.y >= 0 && onPage.x <= width && onPage.y <= height) {
      then?.(onPage);
    }
  };
  pointing.current = (at) => onThePage(at, onPoint);
  tapping.current = (at) => onThePage(at, onTap);
  const onCamera = {
    width: size.width,
    height: size.height,
    transform: [{ translateX: camera.x }, { translateY: camera.y }, { scale: camera.scale }],
  };
  const frame = opening.scale > 0 ? { camera: opening, size } : null;
  const bare = turning !== null;
  const deskDrawing = useMemo(
    () => <DeskDrawing page={size} ruling={ruling} bound={bound} camera={camera} bare={bare} />,
    [size, ruling, bound, camera, bare],
  );
  const penSheet = useMemo<PenSheet>(() => ({ camera, listen }), [camera, listen]);
  return (
    <View
      ref={keepHost}
      style={[styles.desk, turning ? styles.turningDesk : null]}
      onLayout={onLayout}
      accessibilityLabel={label}
    >
      <UnderTheLeaf turning={turning} frame={frame} />
      <TurningLeaf turning={turning} frame={frame}>
        <Canvas style={styles.fill}>{deskDrawing}</Canvas>
        <View style={[styles.above, onCamera]}>
          <PageScale value={scale}>{children}</PageScale>
          {camera.scale > 0
            ? layers.map(({ level, drawn, live }) => (
                <View key={level} style={[styles.layer, undoingCamera(camera, desk.view, level)]}>
                  <Canvas style={styles.fill}>
                    {live ? (
                      <Group transform={cameraTransform(camera)}>{drawn}</Group>
                    ) : (
                      <InkSnapshots
                        ink={drawn}
                        page={size}
                        view={desk.view}
                        camera={camera}
                        held={held}
                      />
                    )}
                  </Canvas>
                </View>
              ))
            : null}
        </View>
        {around ? (
          <View style={[styles.above, styles.untouched, onCamera]}>
            <SheetScale value={camera.scale || 1}>
              <SheetRoom value={roomBeside(camera, desk.view)}>{around}</SheetRoom>
            </SheetScale>
          </View>
        ) : null}
        {controls ? (
          <View ref={keepControls} style={[styles.above, onCamera]}>
            <SheetScale value={camera.scale || 1}>{controls}</SheetScale>
          </View>
        ) : null}
      </TurningLeaf>
      {pencil ? (
        <View ref={keepPencil} style={styles.pencil}>
          <PenSheetContext value={penSheet}>{pencil}</PenSheetContext>
        </View>
      ) : null}
      <LeafComingBack turning={turning} frame={frame} />
    </View>
  );
}

const noLayers: readonly DrawnLayer[] = [];

function undoingCamera(camera: Camera, view: Size, level: number): ViewStyle {
  return {
    width: view.width,
    height: view.height,
    zIndex: level,
    transform: [{ scale: 1 / camera.scale }, { translateX: -camera.x }, { translateY: -camera.y }],
  };
}

function cameraTransform({ x, y, scale }: Camera) {
  return [{ translateX: x }, { translateY: y }, { scale }];
}

function fitsAs(
  desk: { view: Desk; fit: Fit },
  fitting: {
    fit: Fit;
    aside?: number;
    across?: number;
    down?: number;
    from?: number;
    margin?: number;
  },
): boolean {
  return (
    desk.fit === fitting.fit &&
    desk.view.aside === fitting.aside &&
    desk.view.across === fitting.across &&
    desk.view.down === fitting.down &&
    desk.view.from === fitting.from &&
    desk.view.margin === fitting.margin
  );
}

type Gestures = {
  /** A pen, which writes while `down` says so, as it touches `target`, rather than moving the
   *  page or reaching what's under it. Its points are on the screen, from the page's top-left. */
  pen: {
    down(target: EventTarget | null, point: PenPoint, erasing: boolean): boolean;
    move(points: readonly PenPoint[]): void;
    up(points: readonly PenPoint[]): void;
    cancel(): void;
  };
  pinches(): void;
  zoom(factor: number, focus: Point, pan: Point): void;
  pan(by: Point): void;
  point(at: Point): void;
  tap(at: Point): void;
  doubleTaps(): boolean;
  doubleTap(): void;
  letGo(): void;
  catch(): void;
  hold(held: boolean): void;
  pull: {
    starts(): boolean;
    hold(dy: number, time: number, since: number): void;
    follow(dy: number, time: number): void;
    letGo(time: number): void;
  };
  swipe: {
    turns(at: Point): boolean;
    catches(): boolean;
    hold(dx: number, time: number, since: number): void;
    follow(dx: number, time: number): void;
    letGo(time: number): void;
  };
};

type Pull = { pointerId: number; from: Point; since: number; pulling: boolean };

type Drag = {
  pointerId: number;
  from: Point;
  since: number;
  way: "deciding" | "panning" | "swiping";
  last: Point;
};

type SafariTrackpadPinch = Event & { scale: number; clientX: number; clientY: number };

const still: Point = { x: 0, y: 0 };

/** The button a pen's eraser end presses, as pointer events number it. */
const penEraserButton = 5;

const wheelLetsGoAfter = 150;

function followGestures(element: HTMLElement, gestures: Gestures): () => void {
  let pen: number | null = null;
  const pointersOnScreen = new Map<number, Point>();
  const touching = new Map<number, Point>();
  let tapFrom: { pointerId: number; at: Point } | null = null;
  let pull: Pull | null = null;
  let drag: Drag | null = null;
  const stopSwiping = (time: number) => {
    if (drag?.way === "swiping") gestures.swipe.letGo(time);
    drag = null;
  };
  let gestureScale = 1;
  let lastTap: { at: Point; time: number; waiting: ReturnType<typeof setTimeout> } | null = null;
  let wheelZooming: ReturnType<typeof setTimeout> | null = null;
  const wheelZoomed = () => {
    if (wheelZooming) clearTimeout(wheelZooming);
    wheelZooming = setTimeout(() => {
      wheelZooming = null;
      gestures.letGo();
    }, wheelLetsGoAfter);
  };
  const tapped = (point: Point, time: number) => {
    if (!gestures.doubleTaps()) {
      gestures.tap(point);
      return;
    }
    const last = lastTap;
    if (last && time - last.time < pageZoom.doubleTap && distance(last.at, point) < tapSlop * 4) {
      clearTimeout(last.waiting);
      lastTap = null;
      gestures.doubleTap();
      return;
    }
    if (last) clearTimeout(last.waiting);
    const waiting = setTimeout(() => {
      lastTap = null;
      gestures.tap(point);
    }, pageZoom.doubleTap);
    lastTap = { at: point, time, waiting };
  };
  const endPull = (event: PointerEvent) => {
    if (pull?.pointerId !== event.pointerId) return;
    if (pull.pulling) gestures.pull.letGo(event.timeStamp);
    pull = null;
  };
  const pulled = (event: PointerEvent): boolean => {
    if (pull?.pointerId !== event.pointerId) return false;
    const now = onScreen(event);
    const by = { x: now.x - pull.from.x, y: now.y - pull.from.y };
    if (!pull.pulling) {
      if (Math.hypot(by.x, by.y) < pullAfterPoints) return false;
      if (by.y <= Math.abs(by.x)) {
        pull = null;
        return false;
      }
      pull.pulling = true;
      tapFrom = null;
      gestures.pull.hold(by.y, event.timeStamp, pull.since);
    }
    gestures.pull.follow(by.y, event.timeStamp);
    return true;
  };
  const onScreen = (event: { clientX: number; clientY: number }): Point => ({
    x: event.clientX,
    y: event.clientY,
  });
  const at = (event: { clientX: number; clientY: number }): Point => {
    const box = element.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const dragged = (drag: Drag, now: Point, time: number) => {
    const by = { x: now.x - drag.from.x, y: now.y - drag.from.y };
    if (drag.way === "deciding") {
      if (Math.hypot(by.x, by.y) < swipeAfterPoints) return;
      drag.way = Math.abs(by.x) > Math.abs(by.y) ? "swiping" : "panning";
      if (drag.way === "panning") gestures.pan(by);
      else gestures.swipe.hold(by.x, time, drag.since);
    } else if (drag.way === "panning") {
      gestures.pan({ x: now.x - drag.last.x, y: now.y - drag.last.y });
    }
    if (drag.way === "swiping") gestures.swipe.follow(by.x, time);
    drag.last = now;
  };

  const touched = (event: PointerEvent) => touching.set(event.pointerId, onScreen(event));
  const untouched = (event: PointerEvent) => touching.delete(event.pointerId);
  const takeBack = (event: PointerEvent) => {
    for (const [pointerId, point] of touching) {
      if (pointerId === event.pointerId || pointersOnScreen.has(pointerId)) continue;
      try {
        element.setPointerCapture(pointerId);
      } catch {
        touching.delete(pointerId);
        continue;
      }
      if (pointersOnScreen.size === 0) {
        gestures.hold(true);
        gestures.catch();
      }
      pointersOnScreen.set(pointerId, point);
    }
  };

  const penPoint = (event: PointerEvent): PenPoint => {
    const { altitudeAngle, azimuthAngle } = event as PointerEvent & {
      altitudeAngle?: number;
      azimuthAngle?: number;
    };
    return {
      ...at(event),
      time: event.timeStamp,
      pressure: event.pressure,
      ...(typeof altitudeAngle === "number" && typeof azimuthAngle === "number"
        ? { altitude: altitudeAngle, azimuth: azimuthAngle }
        : {}),
    };
  };
  const penPoints = (event: PointerEvent): PenPoint[] => {
    const coalesced = event.getCoalescedEvents?.() ?? [];
    return (coalesced.length > 0 ? coalesced : [event]).map(penPoint);
  };
  const penTakes = (event: PointerEvent): boolean => {
    if (event.pointerId !== pen) return false;
    event.stopImmediatePropagation();
    return true;
  };

  const listeners: [string, (event: never) => void, AddEventListenerOptions?][] = [
    [
      "pointerdown",
      (event: PointerEvent) => {
        if (event.pointerType !== "pen" || pen !== null) return;
        const erasing = event.button === penEraserButton;
        if (!gestures.pen.down(event.target, penPoint(event), erasing)) return;
        event.stopImmediatePropagation();
        event.preventDefault();
        element.setPointerCapture(event.pointerId);
        pen = event.pointerId;
      },
      { capture: true },
    ],
    [
      "pointermove",
      (event: PointerEvent) => {
        if (penTakes(event)) gestures.pen.move(penPoints(event));
      },
      { capture: true },
    ],
    [
      "pointerup",
      (event: PointerEvent) => {
        if (!penTakes(event)) return;
        pen = null;
        gestures.pen.up([]);
      },
      { capture: true },
    ],
    [
      "pointercancel",
      (event: PointerEvent) => {
        if (!penTakes(event)) return;
        pen = null;
        gestures.pen.cancel();
      },
      { capture: true },
    ],
    ["pointerdown", touched, { capture: true }],
    [
      "pointermove",
      (event: PointerEvent) => {
        if (touching.has(event.pointerId)) touched(event);
      },
      { capture: true },
    ],
    ["pointerup", untouched, { capture: true }],
    ["pointercancel", untouched, { capture: true }],
    [
      "pointerdown",
      (event: PointerEvent) => {
        takeBack(event);
        element.setPointerCapture(event.pointerId);
        const first = pointersOnScreen.size === 0;
        const caught = first && gestures.swipe.catches();
        if (first) {
          gestures.hold(true);
          gestures.catch();
        }
        tapFrom =
          first && !caught && event.button === 0
            ? { pointerId: event.pointerId, at: at(event) }
            : null;
        if (!first && pull?.pulling) gestures.pull.letGo(event.timeStamp);
        pull =
          first && !caught && gestures.pull.starts()
            ? {
                pointerId: event.pointerId,
                from: onScreen(event),
                since: event.timeStamp,
                pulling: false,
              }
            : null;
        if (first) {
          drag = {
            pointerId: event.pointerId,
            from: at(event),
            since: event.timeStamp,
            way: caught ? "swiping" : gestures.swipe.turns(at(event)) ? "deciding" : "panning",
            last: at(event),
          };
          if (caught) gestures.swipe.hold(0, event.timeStamp, event.timeStamp);
        } else {
          stopSwiping(event.timeStamp);
        }
        if (pointersOnScreen.size === 1) gestures.pinches();
        pointersOnScreen.set(event.pointerId, onScreen(event));
      },
    ],
    [
      "pointermove",
      (event: PointerEvent) => {
        gestures.point(at(event));
        const before = pointersOnScreen.get(event.pointerId);
        if (!before) return;
        if (pulled(event)) return;
        const now = onScreen(event);
        const other = [...pointersOnScreen].find(([id]) => id !== event.pointerId)?.[1];
        pointersOnScreen.set(event.pointerId, now);
        if (!other) {
          if (drag?.pointerId === event.pointerId) dragged(drag, at(event), event.timeStamp);
          else gestures.pan({ x: now.x - before.x, y: now.y - before.y });
          return;
        }
        const apart = distance(before, other);
        if (apart === 0) return;
        const from = midpoint(before, other);
        const to = midpoint(now, other);
        gestures.zoom(distance(now, other) / apart, at({ clientX: from.x, clientY: from.y }), {
          x: to.x - from.x,
          y: to.y - from.y,
        });
      },
    ],
    [
      "pointerup",
      (event: PointerEvent) => {
        pointersOnScreen.delete(event.pointerId);
        if (pointersOnScreen.size === 0) {
          gestures.hold(false);
          gestures.letGo();
        }
        endPull(event);
        if (drag?.pointerId === event.pointerId && drag.way === "swiping") {
          gestures.swipe.letGo(event.timeStamp);
        }
        if (drag?.pointerId === event.pointerId) drag = null;
        const from = tapFrom;
        if (from?.pointerId !== event.pointerId) return;
        tapFrom = null;
        if (distance(from.at, at(event)) < tapSlop) tapped(at(event), event.timeStamp);
      },
    ],
    [
      "pointercancel",
      (event: PointerEvent) => {
        pointersOnScreen.delete(event.pointerId);
        if (pointersOnScreen.size === 0) {
          gestures.hold(false);
          gestures.letGo();
        }
        tapFrom = null;
        endPull(event);
        if (drag?.pointerId === event.pointerId) stopSwiping(event.timeStamp);
      },
    ],
    [
      "wheel",
      (event: WheelEvent) => {
        event.preventDefault();
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
        const delta = { x: event.deltaX * unit, y: event.deltaY * unit };
        if (event.ctrlKey) {
          if (!wheelZooming) gestures.pinches();
          gestures.zoom(2 ** (-delta.y / 200), at(event), still);
          wheelZoomed();
        } else {
          gestures.pan({ x: -delta.x, y: -delta.y });
        }
      },
      { passive: false },
    ],
    [
      "gesturestart",
      (event: SafariTrackpadPinch) => {
        event.preventDefault();
        gestureScale = 1;
        gestures.pinches();
      },
    ],
    [
      "gesturechange",
      (event: SafariTrackpadPinch) => {
        event.preventDefault();
        if (pointersOnScreen.size > 0) return;
        gestures.zoom(event.scale / gestureScale, at(event), still);
        gestureScale = event.scale;
        wheelZoomed();
      },
    ],
  ];

  element.style.touchAction = "none";
  element.style.userSelect = "none";
  for (const [type, listener, options] of listeners) {
    element.addEventListener(type, listener as EventListener, options);
  }
  return () => {
    if (lastTap) clearTimeout(lastTap.waiting);
    if (wheelZooming) clearTimeout(wheelZooming);
    for (const [type, listener, options] of listeners) {
      element.removeEventListener(type, listener as EventListener, options);
    }
  };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  desk: { flex: 1, ...clipped },
  turningDesk: { overflow: "visible", backgroundColor: colours.surface },
  layer: {
    position: "absolute",
    left: 0,
    top: 0,
    transformOrigin: "0 0",
    pointerEvents: "none",
  },
  above: {
    position: "absolute",
    left: 0,
    top: 0,
    transformOrigin: "0 0",
    pointerEvents: "box-none",
  },
  untouched: { pointerEvents: "none" },
  pencil: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, pointerEvents: "box-none" },
});
