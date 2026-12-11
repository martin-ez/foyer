import type { PageSize } from "@foyer/shared";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View, type ViewStyle } from "react-native";
import { Canvas, Group } from "react-native-skia";
import { colours, pageZoom, sizes } from "../design/tokens";
import { DeskDrawing } from "./desk-drawing";
import { InkSnapshots } from "./ink-snapshots";
import type { Bound, Ruling } from "./page-drawing";
import { usePageFitting } from "./page-fit";
import { PageScale, SheetRoom, SheetScale } from "./page-scale";
import { swipeAfterPoints } from "./page-turn";
import { LeafComingBack, TurningLeaf, UnderTheLeaf, usePageTurning } from "./page-turning";
import { pullAfterPoints, usePaperPull } from "./paper-pull";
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
  zoomSpread,
} from "./sheet-camera";
import type { DrawnLayer } from "./stacking";
import { tapSlop } from "./sticker-drag";
import { useWriting } from "./writing";

/** A page on the desk, drawn by Skia in a canvas the size of the view, fitted as its layout asks.
 *  Pinching, or scrolling with ctrl held, zooms it; dragging or scrolling moves it, and dragging
 *  down from its top pulls off a paper it lies on. A click that doesn't move is a tap. */
export function PageSheet({
  size,
  ruling,
  bound,
  label,
  onPoint,
  onTap,
  children,
  layers = noLayers,
  around,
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
  /** The Apple Pencil's view, which the web app doesn't have. */
  pencil?: ReactNode;
  /** Views a view draws around the page and over it rather than on it, such as the hours beside a
   *  day and the line of now, laid out in the page's points, sized for the screen by
   *  `useSheetScale`. They take no touches. */
  around?: ReactNode;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const keepHost = useCallback((view: unknown) => setHost(view as HTMLElement | null), []);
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
    return followGestures(host, {
      zoom: (factor, focus, pan) => {
        const spread = spreading.current;
        if (!spread) {
          setDesk((before) => ({
            ...before,
            camera: zoomCamera(before.camera, before.view, page.current, factor, focus, pan),
          }));
          return;
        }
        const zoomed = zoomSpread(
          shown.current,
          shownDesk.current,
          page.current,
          factor,
          focus,
          pan,
          spread,
        );
        shown.current = zoomed.camera;
        setDesk((before) => ({ ...before, camera: zoomed.camera }));
        spread.onWidth(zoomed.width);
      },
      pan: (by) => {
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
      letGo: () => spreading.current?.onLetGo(),
      catch: () => spreading.current?.onCatch(),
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

  const camera = spread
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
      </TurningLeaf>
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

const wheelLetsGoAfter = 150;

function followGestures(element: HTMLElement, gestures: Gestures): () => void {
  const pointersOnScreen = new Map<number, Point>();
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

  const listeners: [string, (event: never) => void, AddEventListenerOptions?][] = [
    [
      "pointerdown",
      (event: PointerEvent) => {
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
  desk: { flex: 1, overflow: "hidden" },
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
});
