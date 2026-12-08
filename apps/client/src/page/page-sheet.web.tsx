import type { PageSize } from "@foyer/shared";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";
import { Canvas } from "react-native-skia";
import { DeskDrawing } from "./desk-drawing";
import { InkSnapshots } from "./ink-snapshots";
import type { Bound, Ruling } from "./page-drawing";
import { usePageFitting } from "./page-fit";
import { PageScale, SheetScale } from "./page-scale";
import { pullAfterPoints, usePaperPull } from "./paper-pull";
import {
  atTop,
  type Camera,
  type Desk,
  type Fit,
  openingCamera,
  type Point,
  panCamera,
  pointOnPage,
  resizeCamera,
  zoomCamera,
} from "./sheet-camera";
import { tapSlop } from "./sticker-drag";

/** A page lying on the desk, drawn by Skia in a canvas the size of the view, fitted as its layout
 *  asks. Pinching, or scrolling with ctrl held, zooms it; dragging or scrolling moves it. A click
 *  that doesn't move is a tap. On a paper lying over a list, dragging down from the page's top
 *  pulls the paper off. */
export function PageSheet({
  size,
  ruling,
  bound,
  drawn,
  label,
  onPoint,
  onTap,
  children,
  ink,
  around,
}: {
  size: PageSize;
  /** What's printed on the page, such as a calendar's grid. */
  ruling?: Ruling;
  /** How the page lies open in its notebook, when it's a notebook's. */
  bound?: Bound;
  /** Skia elements drawn on the page above what's printed on it, in its own points, such as its
   *  text. */
  drawn?: ReactNode;
  label: string;
  /** Called as the pointer moves over the page, in points from its top-left corner. */
  onPoint?: (at: Point) => void;
  /** Called when the page itself is clicked or tapped, rather than something on it, in points from
   *  its top-left corner. */
  onTap?: (at: Point) => void;
  /** Views above the page, laid out in its own points. Only those that ask for the pointer, such
   *  as stickers, take it. */
  children?: ReactNode;
  /** Skia elements drawn above everything else on the page, in its own points, such as its ink.
   *  They're drawn again only when a new element is given, and shown from pictures of them while
   *  the page moves and zooms. */
  ink?: ReactNode;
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
  const { fit, aside, across, onFitted } = usePageFitting();
  const fitting = useRef({ fit, aside, across });
  fitting.current = { fit, aside, across };
  const [desk, setDesk] = useState<{ view: Desk; camera: Camera; fit: Fit }>({
    view: { width: 0, height: 0, aside, across },
    camera: { x: 0, y: 0, scale: 0 },
    fit,
  });

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const view = { width, height, aside: fitting.current.aside, across: fitting.current.across };
    setDesk((before) => ({
      view,
      camera: fitsAs(before, fitting.current)
        ? resizeCamera(before.camera, before.view, view, page.current, before.fit)
        : openingCamera(view, page.current, fitting.current.fit),
      fit: fitting.current.fit,
    }));
  };
  useEffect(() => {
    setDesk((before) => {
      if (fitsAs(before, { fit, aside, across })) return before;
      const view = { ...before.view, aside, across };
      return { view, camera: openingCamera(view, page.current, fit), fit };
    });
  }, [fit, aside, across]);
  const opening = openingCamera({ ...desk.view, aside, across }, size, fit);
  const fittedWidth = size.width * opening.scale;
  useEffect(() => {
    if (fittedWidth > 0) {
      onFitted?.({ width: fittedWidth, top: opening.y, deskHeight: desk.view.height });
    }
  }, [fittedWidth, opening.y, desk.view.height, onFitted]);

  useEffect(() => {
    if (!host) return;
    return followGestures(host, {
      zoom: (factor, focus, pan) =>
        setDesk((before) => ({
          ...before,
          camera: zoomCamera(before.camera, before.view, page.current, factor, focus, pan),
        })),
      pan: (by) =>
        setDesk((before) => ({
          ...before,
          camera: panCamera(before.camera, before.view, page.current, by),
        })),
      point: (at) => pointing.current?.(at),
      tap: (at) => tapping.current?.(at),
      hold: setHeld,
      pull: {
        starts: () =>
          pulling.current !== null && atTop(shown.current, shownDesk.current.view, page.current),
        move: (dy) => pulling.current?.move(dy),
        letGo: (dy, speed) => pulling.current?.letGo(dy, speed),
      },
    });
  }, [host]);

  const camera =
    desk.camera.scale > 0 && fitsAs(desk, { fit, aside, across }) ? desk.camera : opening;
  const shown = useRef(camera);
  shown.current = camera;
  const shownDesk = useRef(desk);
  shownDesk.current = desk;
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
  return (
    <View ref={keepHost} style={styles.desk} onLayout={onLayout} accessibilityLabel={label}>
      <Canvas style={styles.fill}>
        <DeskDrawing page={size} ruling={ruling} bound={bound} camera={camera}>
          {drawn}
        </DeskDrawing>
      </Canvas>
      <View style={[styles.above, onCamera]}>
        <PageScale value={scale}>{children}</PageScale>
      </View>
      {ink ? (
        <Canvas style={styles.over}>
          <InkSnapshots ink={ink} page={size} view={desk.view} camera={camera} held={held} />
        </Canvas>
      ) : null}
      {around ? (
        <View style={[styles.above, styles.untouched, onCamera]}>
          <SheetScale value={camera.scale || 1}>{around}</SheetScale>
        </View>
      ) : null}
    </View>
  );
}

function fitsAs(
  desk: { view: Desk; fit: Fit },
  fitting: { fit: Fit; aside?: number; across?: number },
): boolean {
  return (
    desk.fit === fitting.fit &&
    desk.view.aside === fitting.aside &&
    desk.view.across === fitting.across
  );
}

type Gestures = {
  zoom(factor: number, focus: Point, pan: Point): void;
  pan(by: Point): void;
  point(at: Point): void;
  tap(at: Point): void;
  hold(held: boolean): void;
  pull: { starts(): boolean; move(dy: number): void; letGo(dy: number, speed: number): void };
};

/** A drag that started with the page at its top, which pulls its paper off once it moves down,
 *  measured on the screen, since the paper moves with it. */
type Pull = {
  pointerId: number;
  from: Point;
  pulling: boolean;
  last: { y: number; time: number; speed: number };
};

type SafariTrackpadPinch = Event & { scale: number; clientX: number; clientY: number };

const still: Point = { x: 0, y: 0 };

function followGestures(element: HTMLElement, gestures: Gestures): () => void {
  const pointers = new Map<number, Point>();
  let tapFrom: { pointerId: number; at: Point } | null = null;
  let pull: Pull | null = null;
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

  const listeners: [string, (event: never) => void, AddEventListenerOptions?][] = [
    [
      "pointerdown",
      (event: PointerEvent) => {
        element.setPointerCapture(event.pointerId);
        if (pointers.size === 0) gestures.hold(true);
        tapFrom =
          pointers.size === 0 && event.button === 0
            ? { pointerId: event.pointerId, at: at(event) }
            : null;
        if (pointers.size > 0) endPull(event);
        pull =
          pointers.size === 0 && gestures.pull.starts()
            ? {
                pointerId: event.pointerId,
                from: onScreen(event),
                pulling: false,
                last: { y: event.clientY, time: event.timeStamp, speed: 0 },
              }
            : null;
        pointers.set(event.pointerId, at(event));
      },
    ],
    [
      "pointermove",
      (event: PointerEvent) => {
        gestures.point(at(event));
        const before = pointers.get(event.pointerId);
        if (!before) return;
        if (pulled(event)) return;
        const now = at(event);
        const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
        pointers.set(event.pointerId, now);
        if (!other) {
          gestures.pan({ x: now.x - before.x, y: now.y - before.y });
          return;
        }
        const apart = distance(before, other);
        if (apart === 0) return;
        const from = midpoint(before, other);
        const to = midpoint(now, other);
        gestures.zoom(distance(now, other) / apart, from, { x: to.x - from.x, y: to.y - from.y });
      },
    ],
    [
      "pointerup",
      (event: PointerEvent) => {
        pointers.delete(event.pointerId);
        if (pointers.size === 0) gestures.hold(false);
        endPull(event);
        const from = tapFrom;
        if (from?.pointerId !== event.pointerId) return;
        tapFrom = null;
        if (distance(from.at, at(event)) < tapSlop) gestures.tap(at(event));
      },
    ],
    [
      "pointercancel",
      (event: PointerEvent) => {
        pointers.delete(event.pointerId);
        if (pointers.size === 0) gestures.hold(false);
        tapFrom = null;
        endPull(event);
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
        if (pointers.size > 0) return;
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
  over: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, pointerEvents: "none" },
  above: {
    position: "absolute",
    left: 0,
    top: 0,
    transformOrigin: "0 0",
    pointerEvents: "box-none",
  },
  untouched: { pointerEvents: "none" },
});
