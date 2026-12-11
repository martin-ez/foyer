import type { PageSize } from "@foyer/shared";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View, type ViewStyle } from "react-native";
import { Canvas, Group } from "react-native-skia";
import { colours } from "../design/tokens";
import { DeskDrawing } from "./desk-drawing";
import { InkSnapshots } from "./ink-snapshots";
import type { Bound, Ruling } from "./page-drawing";
import { usePageFitting } from "./page-fit";
import { PageScale, SheetRoom, SheetScale } from "./page-scale";
import { swipeAfterPoints, swipedTurn } from "./page-turn";
import { LeafComingBack, TurningLeaf, UnderTheLeaf, usePageTurning } from "./page-turning";
import { pullAfterPoints, usePaperPull } from "./paper-pull";
import {
  atTop,
  type Camera,
  type Desk,
  type Fit,
  fitsAcross,
  fittedCamera,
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
  /** Skia elements drawn on the page above what's printed on it, in its own points, such as its
   *  ink and text, each layer in a canvas stacked among `children` at its level. A layer is drawn
   *  again only when a new element is given, and shown from pictures of it while the page moves
   *  and zooms, unless it's `live`. */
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
  const { fit, aside, across, down, from, onFitted, spread } = usePageFitting();
  const spreading = useRef(spread);
  spreading.current = spread;
  const turning = usePageTurning();
  const latestTurning = useRef(turning);
  latestTurning.current = turning;
  const placing = { fit, aside, across, down, from };
  const fitting = useRef(placing);
  fitting.current = placing;
  const [desk, setDesk] = useState<{ view: Desk; camera: Camera; fit: Fit }>({
    view: { width: 0, height: 0, aside, across, down, from },
    camera: { x: 0, y: 0, scale: 0 },
    fit,
  });

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const { aside, across, down, from } = fitting.current;
    const view = { width, height, aside, across, down, from };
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
      const placing = { fit, aside, across, down, from };
      if (spreading.current || fitsAs(before, placing)) return before;
      const view = { ...before.view, aside, across, down, from };
      return { view, camera: openingCamera(view, page.current, fit), fit };
    });
  }, [fit, aside, across, down, from]);
  const shownDesk = useRef(desk.view);
  shownDesk.current = desk.view;
  const opening = openingCamera({ ...desk.view, aside, across, down, from }, size, fit);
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
        setDesk((before) => ({ ...before, camera: zoomed.camera }));
        spread.onWidth(zoomed.width);
      },
      pan: (by) => {
        const spread = spreading.current;
        const from = shown.current;
        setDesk((before) => ({
          ...before,
          camera: spread
            ? spreadCamera(
                { ...from, x: from.x + by.x, y: from.y + by.y },
                before.view,
                page.current,
                page.current.width * from.scale,
                spread,
              )
            : panCamera(before.camera, before.view, page.current, by),
        }));
      },
      point: (at) => pointing.current?.(at),
      tap: (at) => tapping.current?.(at),
      hold: setHeld,
      pull: {
        starts: () =>
          pulling.current !== null && atTop(shown.current, shownDesk.current, page.current),
        move: (dy) => pulling.current?.move(dy),
        letGo: (dy, speed) => pulling.current?.letGo(dy, speed),
      },
      swipe: {
        turns: () =>
          latestTurning.current?.swipes === true &&
          fitsAcross(shownDesk.current, page.current, shown.current.scale),
        move: (dx) => {
          const turning = latestTurning.current;
          turning?.drag(swipedTurn(dx, page.current.width * shown.current.scale, turning));
        },
        letGo: (dx, velocity) => {
          const turning = latestTurning.current;
          const width = page.current.width * shown.current.scale;
          turning?.letGo(swipedTurn(dx, width, turning), velocity);
        },
      },
    });
  }, [host]);

  const camera = spread
    ? spreadCamera(
        desk.camera.scale > 0 ? desk.camera : opening,
        desk.view,
        size,
        spread.width > spread.beside + spreadSlop
          ? spread.width
          : size.width * fittedCamera(desk.view, size).scale,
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
  return (
    <View
      ref={keepHost}
      style={[styles.desk, turning ? styles.turningDesk : null]}
      onLayout={onLayout}
      accessibilityLabel={label}
    >
      <UnderTheLeaf turning={turning} frame={frame} />
      <TurningLeaf turning={turning} frame={frame}>
        <Canvas style={styles.fill}>
          <DeskDrawing
            page={size}
            ruling={ruling}
            bound={bound}
            camera={camera}
            bare={turning !== null}
          />
        </Canvas>
        <View style={[styles.above, onCamera]}>
          <PageScale value={scale}>{children}</PageScale>
          {camera.scale > 0
            ? layers.map(({ level, drawn, live }) => (
                <View key={level} style={[styles.layer, offCamera(camera, desk.view, level)]}>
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

/** Where a view the size of the desk goes, at `level`, among views the camera moves: back where the
 *  desk is, so a canvas in it draws at the screen's own scale. */
function offCamera(camera: Camera, view: Size, level: number): ViewStyle {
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
  fitting: { fit: Fit; aside?: number; across?: number; down?: number; from?: number },
): boolean {
  return (
    desk.fit === fitting.fit &&
    desk.view.aside === fitting.aside &&
    desk.view.across === fitting.across &&
    desk.view.down === fitting.down &&
    desk.view.from === fitting.from
  );
}

type Gestures = {
  zoom(factor: number, focus: Point, pan: Point): void;
  pan(by: Point): void;
  point(at: Point): void;
  tap(at: Point): void;
  hold(held: boolean): void;
  pull: { starts(): boolean; move(dy: number): void; letGo(dy: number, speed: number): void };
  swipe: {
    turns(): boolean;
    move(dx: number): void;
    letGo(dx: number, velocity: number): void;
  };
};

type Pull = {
  pointerId: number;
  from: Point;
  pulling: boolean;
  last: { y: number; time: number; speed: number };
};

type Drag = {
  pointerId: number;
  from: Point;
  way: "deciding" | "panning" | "swiping";
  last: Point & { time: number };
  recentMoves: { x: number; time: number }[];
};

const stillMovingWithinMs = 80;

function sidewaysPointsPerMs(recentMoves: readonly { x: number; time: number }[]): number {
  const first = recentMoves[0];
  const last = recentMoves.at(-1);
  if (!first || !last || first === last) return 0;
  return (last.x - first.x) / Math.max(1, last.time - first.time);
}

type SafariTrackpadPinch = Event & { scale: number; clientX: number; clientY: number };

const still: Point = { x: 0, y: 0 };

function followGestures(element: HTMLElement, gestures: Gestures): () => void {
  const pointersOnScreen = new Map<number, Point>();
  let tapFrom: { pointerId: number; at: Point } | null = null;
  let pull: Pull | null = null;
  let drag: Drag | null = null;
  const stopSwiping = () => {
    if (drag?.way === "swiping") gestures.swipe.letGo(0, 0);
    drag = null;
  };
  let gestureScale = 1;
  const endPull = (event: PointerEvent) => {
    if (pull?.pointerId !== event.pointerId) return;
    if (pull.pulling) gestures.pull.letGo(onScreen(event).y - pull.from.y, pull.last.speed);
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
    }
    const time = event.timeStamp;
    const speed = time > pull.last.time ? (now.y - pull.last.y) / (time - pull.last.time) : 0;
    pull.last = { y: now.y, time, speed };
    gestures.pull.move(by.y);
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
    } else if (drag.way === "panning") {
      gestures.pan({ x: now.x - drag.last.x, y: now.y - drag.last.y });
    }
    const lately = drag.recentMoves.filter((then) => time - then.time <= stillMovingWithinMs);
    drag.recentMoves = [
      ...(lately.length > 0 ? lately : drag.recentMoves.slice(-1)),
      { x: now.x, time },
    ];
    if (drag.way === "swiping") gestures.swipe.move(by.x);
    drag.last = { x: now.x, y: now.y, time };
  };

  const listeners: [string, (event: never) => void, AddEventListenerOptions?][] = [
    [
      "pointerdown",
      (event: PointerEvent) => {
        element.setPointerCapture(event.pointerId);
        if (pointersOnScreen.size === 0) gestures.hold(true);
        tapFrom =
          pointersOnScreen.size === 0 && event.button === 0
            ? { pointerId: event.pointerId, at: at(event) }
            : null;
        if (pointersOnScreen.size > 0 && pull?.pulling) gestures.pull.letGo(0, 0);
        pull =
          pointersOnScreen.size === 0 && gestures.pull.starts()
            ? {
                pointerId: event.pointerId,
                from: onScreen(event),
                pulling: false,
                last: { y: event.clientY, time: event.timeStamp, speed: 0 },
              }
            : null;
        if (pointersOnScreen.size === 0) {
          drag = {
            pointerId: event.pointerId,
            from: at(event),
            way: gestures.swipe.turns() ? "deciding" : "panning",
            last: { ...at(event), time: event.timeStamp },
            recentMoves: [{ x: at(event).x, time: event.timeStamp }],
          };
        } else {
          stopSwiping();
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
        if (pointersOnScreen.size === 0) gestures.hold(false);
        endPull(event);
        if (drag?.pointerId === event.pointerId && drag.way === "swiping") {
          const resting = event.timeStamp - drag.last.time > stillMovingWithinMs;
          gestures.swipe.letGo(
            at(event).x - drag.from.x,
            resting ? 0 : sidewaysPointsPerMs(drag.recentMoves),
          );
        }
        if (drag?.pointerId === event.pointerId) drag = null;
        const from = tapFrom;
        if (from?.pointerId !== event.pointerId) return;
        tapFrom = null;
        if (distance(from.at, at(event)) < tapSlop) gestures.tap(at(event));
      },
    ],
    [
      "pointercancel",
      (event: PointerEvent) => {
        pointersOnScreen.delete(event.pointerId);
        if (pointersOnScreen.size === 0) gestures.hold(false);
        tapFrom = null;
        endPull(event);
        if (drag?.pointerId === event.pointerId) stopSwiping();
      },
    ],
    [
      "wheel",
      (event: WheelEvent) => {
        event.preventDefault();
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
        const delta = { x: event.deltaX * unit, y: event.deltaY * unit };
        if (event.ctrlKey) gestures.zoom(2 ** (-delta.y / 200), at(event), still);
        else gestures.pan({ x: -delta.x, y: -delta.y });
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
      },
    ],
  ];

  element.style.touchAction = "none";
  element.style.userSelect = "none";
  for (const [type, listener, options] of listeners) {
    element.addEventListener(type, listener as EventListener, options);
  }
  return () => {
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
