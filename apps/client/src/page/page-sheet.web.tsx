import type { PageSize } from "@foyer/shared";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Animated, type LayoutChangeEvent, StyleSheet, View, type ViewStyle } from "react-native";
import { Canvas, Group } from "react-native-skia";
import { FingerSpeed } from "../design/letting-go";
import { glide, letGo, moveAt, reducingMotion } from "../design/motion";
import { clipped } from "../design/styles";
import { colours, paces, pageZoom, sizes } from "../design/tokens";
import { DeskDrawing } from "./desk-drawing";
import { InkSnapshots } from "./ink-snapshots";
import type { Bound, Ruling } from "./page-drawing";
import { usePageFitting } from "./page-fit";
import { usePageMap } from "./page-map";
import { PageScale, SheetRoom, SheetScale, ShownPart } from "./page-scale";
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
  centredOn,
  type Desk,
  edgesShowing,
  type Fit,
  fitsAcross,
  largerThanDesk,
  openingCamera,
  type Point,
  panCamera,
  pointOnPage,
  resizeCamera,
  roomBeside,
  roomForPen,
  type Size,
  shownPart,
  spreadCamera,
  spreadSlop,
  zoomCamera,
  zoomFreely,
  zoomSpread,
} from "./sheet-camera";
import type { DrawnLayer } from "./stacking";
import { tapSlop } from "./sticker-drag";
import { pointerTaken, tapTaken } from "./taken-taps";
import { useWriting, type Writing, WritingContext } from "./writing";

/** A page on the desk, drawn by Skia, fitted as its layout asks. Pinching, or ctrl or ⌘ and
 *  scrolling, zooms it, or from its fitted size moves between papers where its view lets it.
 *  Dragging or scrolling moves it, down from its top pulls off its paper, and a still click taps. */
export function PageSheet({
  size,
  ruling,
  bound,
  label,
  onPoint,
  onTap,
  onDoubleTap,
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
  /** Called when the paper is tapped or clicked twice, not something on it or its strip, in its
   *  points, where a double tap would otherwise zoom it, as one still does on its desk and strip. A
   *  single tap then waits to see whether a second follows. */
  onDoubleTap?: (at: Point) => void;
  /** Views above the page, laid out in its own points. Only those that ask for the pointer, such
   *  as stickers, take it. Those with a `zIndex` stack with `layers` by it. */
  children?: ReactNode;
  /** Skia elements drawn on the page above what's printed on it, in its own points, each layer in
   *  a canvas stacked among `children` at its level, drawn again only when given a new element and
   *  shown from pictures of it while the page moves and zooms, unless it's `live`. */
  layers?: readonly DrawnLayer[];
  /** Views over the page, unturned with it, that take the touches they ask for, such as a pen's
   *  tools. A pen elsewhere on the page, but for `controls`, writes through them, which hear it
   *  with `usePenSheet`, unless they let it move the page as a finger does. */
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
  const doubleTapping = useRef<((at: Point) => void) | undefined>(undefined);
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
  const moving = useRef<(() => void) | null>(null);
  const stopMoving = useCallback(() => {
    moving.current?.();
    moving.current = null;
  }, []);
  const map = usePageMap();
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
  shownDesk.current = spread ? { ...desk.view, covered: spread.covered } : desk.view;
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
    const panBy = (by: Point): boolean => {
      const spread = spreading.current;
      const from = shown.current;
      const moved = { ...from, x: from.x + by.x, y: from.y + by.y };
      const camera = spread
        ? spreadCamera(
            moved,
            shownDesk.current,
            page.current,
            page.current.width * from.scale,
            spread,
          )
        : panCamera(from, shownDesk.current, page.current, by);
      if (Math.abs(camera.x - from.x) < 1e-3 && Math.abs(camera.y - from.y) < 1e-3) return false;
      shown.current = camera;
      setDesk((before) => ({ ...before, camera }));
      return true;
    };
    makeRoom.current = (lifted) => {
      const spread = spreading.current;
      if (!spread || spread.width < spread.edge - spreadSlop || between.current) return;
      const from = shown.current;
      const view = shownDesk.current;
      const at = { x: from.x + lifted.x * from.scale, y: from.y + lifted.y * from.scale };
      const to = panCamera(from, view, page.current, roomForPen(view, at));
      if (Math.hypot(to.x - from.x, to.y - from.y) < spreadSlop) return;
      stopMoving();
      const place = (camera: Camera) => {
        shown.current = camera;
        setDesk((before) => ({ ...before, camera }));
      };
      if (reducingMotion()) {
        place(to);
        return;
      }
      const along = new Animated.Value(0);
      along.addListener(({ value }) =>
        place({
          x: from.x + (to.x - from.x) * value,
          y: from.y + (to.y - from.y) * value,
          scale: from.scale,
        }),
      );
      const animation = moveAt(along, 1, paces.travelIn, false);
      moving.current = () => animation.stop();
      animation.start(() => along.removeAllListeners());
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
        down: (target, point, erasing) => {
          if (overPage.current(target)) return false;
          stopMoving();
          return hearPen("down", [point], erasing);
        },
        move: (points) => hearPen("move", points),
        up: (points) => hearPen("up", points),
        cancel: () => hearPen("cancel", []),
      },
      pinches: () => {
        stopMoving();
        back.current?.stop();
        back.current = null;
        if (between.current) return;
        decides.current = changing.current !== null && fittedNow();
      },
      zoom: (factor, at, pan, time) => {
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
        spread.onWidth(zoomed.width, time);
      },
      pan: (by) => {
        if (between.current) return;
        stopMoving();
        panBy(by);
      },
      glide: (velocity) => {
        stopMoving();
        if (between.current) return;
        moving.current = glide(velocity, panBy);
      },
      point: (at) => pointing.current?.(at),
      tap: (at) => tapping.current?.(at),
      doubleTaps: () => doubleTapping.current !== undefined,
      doubleTap: (at) => doubleTapping.current?.(at),
      letGo: (time) => {
        decides.current = false;
        const way = between.current;
        if (way) changePaper(way);
        else spreading.current?.onLetGo(time);
      },
      catch: () => {
        stopMoving();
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
          if (latestTurning.current?.swipes !== true) return null;
          const fromEdge =
            at.x <= sizes.edgeSwipe || at.x >= shownDesk.current.width - sizes.edgeSwipe;
          if (latestWriting.current?.writing()) return fromEdge ? eitherWay : null;
          if (fromEdge || fitsAcross(shownDesk.current, page.current, shown.current.scale)) {
            return eitherWay;
          }
          const edges = edgesShowing(shown.current, shownDesk.current, page.current);
          return edges.left || edges.right ? { back: edges.left, on: edges.right } : null;
        },
        catches: () => latestTurning.current?.swipes === true && latestTurning.current.catches(),
        hold: (dx, time, since) =>
          latestTurning.current?.hold(
            Math.min(page.current.width * shown.current.scale, shownDesk.current.width),
            dx,
            time,
            since,
          ),
        follow: (dx, time) => latestTurning.current?.follow(dx, time),
        letGo: (time) => latestTurning.current?.letGo(time),
      },
    });
  }, [host, stopMoving]);

  const openingNow = useRef(opening);
  openingNow.current = opening;
  useEffect(
    () => () => {
      back.current?.stop();
      moving.current?.();
    },
    [],
  );
  const placed = freed
    ? desk.camera.scale > 0
      ? desk.camera
      : opening
    : spread
      ? spreadCamera(
          desk.camera.scale > 0 ? desk.camera : opening,
          { ...desk.view, aside, margin, covered: spread.covered },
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
  const makeRoom = useRef<(lifted: Point) => void>(() => {});
  const scale = useCallback(() => shown.current.scale || 1, []);
  const shownNow = useCallback(
    () => (shown.current.scale > 0 ? shownPart(shown.current, shownDesk.current) : null),
    [],
  );
  const onThePage = (at: Point, then?: (onPage: Point) => void) => {
    const onPage = pointOnPage(camera, at);
    const { width, height } = page.current;
    if (onPage.x >= 0 && onPage.y >= 0 && onPage.x <= width && onPage.y <= height) {
      then?.(onPage);
    }
  };
  pointing.current = (at) => onThePage(at, onPoint);
  tapping.current = (at) => onThePage(at, onTap);
  doubleTapping.current =
    onDoubleTap || spread
      ? (at) => {
          let stuck = false;
          if (onDoubleTap && at.y >= (shownDesk.current.covered ?? 0)) {
            onThePage(at, (onPage) => {
              stuck = true;
              onDoubleTap(onPage);
            });
          }
          if (!stuck) spreading.current?.onDoubleTap();
        }
      : undefined;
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
  const sheetWriting = useMemo<Writing | null>(
    () =>
      writing && {
        wrote: (lifted) => {
          writing.wrote(lifted);
          if (lifted) makeRoom.current(lifted);
        },
        writing: writing.writing,
      },
    [writing],
  );
  useLayoutEffect(() => {
    if (!map || !spread) return;
    const zoomedIn = spread.width >= spread.edge - spreadSlop;
    map.follow(
      shownPart(camera, desk.view),
      size,
      zoomedIn && largerThanDesk(camera, desk.view, size),
    );
  }, [map, spread, camera, desk.view, size]);
  useEffect(
    () =>
      map?.movesWith((at) => {
        stopMoving();
        const camera = centredOn(shown.current, shownDesk.current, page.current, at);
        shown.current = camera;
        setDesk((before) => ({ ...before, camera }));
      }),
    [map, stopMoving],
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
          <PageScale value={scale}>
            <ShownPart value={shownNow}>
              <SheetScale value={camera.scale || 1}>{children}</SheetScale>
            </ShownPart>
          </PageScale>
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
          <WritingContext value={sheetWriting}>
            <PenSheetContext value={penSheet}>{pencil}</PenSheetContext>
          </WritingContext>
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
  pen: {
    down(target: EventTarget | null, point: PenPoint, erasing: boolean): boolean;
    move(points: readonly PenPoint[]): void;
    up(points: readonly PenPoint[]): void;
    cancel(): void;
  };
  pinches(): void;
  zoom(factor: number, focus: Point, pan: Point, time: number): void;
  pan(by: Point): void;
  glide(velocity: Point): void;
  point(at: Point): void;
  tap(at: Point): void;
  doubleTaps(): boolean;
  doubleTap(at: Point): void;
  letGo(time: number): void;
  catch(): void;
  hold(held: boolean): void;
  pull: {
    starts(): boolean;
    hold(dy: number, time: number, since: number): void;
    follow(dy: number, time: number): void;
    letGo(time: number): void;
  };
  swipe: {
    turns(at: Point): Ways | null;
    catches(): boolean;
    hold(dx: number, time: number, since: number): void;
    follow(dx: number, time: number): void;
    letGo(time: number): void;
  };
};

type Ways = { back: boolean; on: boolean };

const eitherWay: Ways = { back: true, on: true };

type Pull = { pointerId: number; from: Point; since: number; pulling: boolean };

type Drag = {
  pointerId: number;
  from: Point;
  since: number;
  way: "deciding" | "panning" | "swiping";
  turns: Ways;
  last: Point;
};

class Touch {
  #x = new FingerSpeed();
  #y = new FingerSpeed();
  zoomed = false;
  moved = false;
  elsewise = false;

  start(): void {
    this.zoomed = false;
    this.moved = false;
    this.elsewise = false;
  }

  restartFrom(at: Point, time: number): void {
    this.#x.start(at.x, time);
    this.#y.start(at.y, time);
  }

  follow(at: Point, time: number): void {
    this.#x.move(at.x, time);
    this.#y.move(at.y, time);
  }

  glidesAt(time: number): Point | null {
    if (this.zoomed || this.elsewise || !this.moved) return null;
    return { x: this.#x.at(time), y: this.#y.at(time) };
  }
}

function middleOf(points: Iterable<Point>): Point | null {
  let count = 0;
  const sum = { x: 0, y: 0 };
  for (const point of points) {
    sum.x += point.x;
    sum.y += point.y;
    count++;
  }
  return count > 0 ? { x: sum.x / count, y: sum.y / count } : null;
}

function editable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

type SafariTrackpadPinch = Event & { scale: number; clientX: number; clientY: number };

const still: Point = { x: 0, y: 0 };

const penEraserButton = 5;

const wheelLetsGoAfter = 150;

const spreadChangeThatZooms = 0.002;

function followGestures(element: HTMLElement, gestures: Gestures): () => void {
  let pen: number | null = null;
  const pointersOnScreen = new Map<number, Point>();
  const touching = new Map<number, Point>();
  let tapFrom: { pointerId: number; at: Point } | null = null;
  let pull: Pull | null = null;
  let drag: Drag | null = null;
  const touch = new Touch();
  const fingersMoved = (time: number) => {
    const middle = middleOf(pointersOnScreen.values());
    if (middle) touch.follow(middle, time);
  };
  const fingersChanged = (time: number) => {
    const middle = middleOf(pointersOnScreen.values());
    if (middle) touch.restartFrom(middle, time);
  };
  const panned = (by: Point) => {
    touch.moved = true;
    gestures.pan(by);
  };
  let spaceHeld = false;
  let over = false;
  let spaceDrag: { pointerId: number; last: Point } | null = null;
  const cursor = () => {
    element.style.cursor = spaceDrag ? "grabbing" : spaceHeld && over ? "grab" : "";
  };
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
      gestures.letGo(performance.now());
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
      gestures.doubleTap(point);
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
      touch.elsewise = true;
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
      const across = Math.abs(by.x) > Math.abs(by.y);
      const turns = across && (by.x > 0 ? drag.turns.back : drag.turns.on);
      drag.way = turns ? "swiping" : "panning";
      if (drag.way === "panning") panned(by);
      else {
        touch.elsewise = true;
        tapFrom = null;
        gestures.swipe.hold(by.x, time, drag.since);
      }
    } else if (drag.way === "panning") {
      panned({ x: now.x - drag.last.x, y: now.y - drag.last.y });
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

  const leftPage = (event: PointerEvent) => {
    pointersOnScreen.delete(event.pointerId);
    if (pointersOnScreen.size === 0) {
      gestures.hold(false);
      gestures.letGo(event.timeStamp);
    }
    tapFrom = null;
    endPull(event);
    if (drag?.pointerId === event.pointerId) stopSwiping(event.timeStamp);
  };

  const listeners: [string, (event: never) => void, AddEventListenerOptions?][] = [
    [
      "pointerdown",
      (event: PointerEvent) => {
        if (!spaceHeld || event.pointerType === "pen" || spaceDrag) return;
        event.stopImmediatePropagation();
        event.preventDefault();
        element.setPointerCapture(event.pointerId);
        spaceDrag = { pointerId: event.pointerId, last: onScreen(event) };
        touch.start();
        touch.restartFrom(onScreen(event), event.timeStamp);
        cursor();
        gestures.hold(true);
        gestures.catch();
      },
      { capture: true },
    ],
    [
      "pointermove",
      (event: PointerEvent) => {
        if (spaceDrag?.pointerId !== event.pointerId) return;
        event.stopImmediatePropagation();
        const now = onScreen(event);
        panned({ x: now.x - spaceDrag.last.x, y: now.y - spaceDrag.last.y });
        touch.follow(now, event.timeStamp);
        spaceDrag.last = now;
      },
      { capture: true },
    ],
    ...(["pointerup", "pointercancel"] as const).map(
      (type) =>
        [
          type,
          (event: PointerEvent) => {
            if (spaceDrag?.pointerId !== event.pointerId) return;
            event.stopImmediatePropagation();
            spaceDrag = null;
            cursor();
            gestures.hold(false);
            const velocity = type === "pointerup" ? touch.glidesAt(event.timeStamp) : null;
            if (velocity) gestures.glide(velocity);
          },
          { capture: true },
        ] as [string, (event: never) => void, AddEventListenerOptions],
    ),
    [
      "pointerenter",
      () => {
        over = true;
        cursor();
      },
    ],
    [
      "pointerleave",
      () => {
        over = false;
        cursor();
      },
    ],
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
          touch.start();
        }
        tapFrom =
          first && !caught && event.button === 0 && !tapTaken(event)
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
          const turns = caught ? eitherWay : gestures.swipe.turns(at(event));
          drag = {
            pointerId: event.pointerId,
            from: onScreen(event),
            since: event.timeStamp,
            way: caught ? "swiping" : turns ? "deciding" : "panning",
            turns: turns ?? eitherWay,
            last: onScreen(event),
          };
          if (caught) {
            touch.elsewise = true;
            gestures.swipe.hold(0, event.timeStamp, event.timeStamp);
          }
        } else {
          stopSwiping(event.timeStamp);
        }
        if (pointersOnScreen.size === 1) gestures.pinches();
        pointersOnScreen.set(event.pointerId, onScreen(event));
        fingersChanged(event.timeStamp);
      },
    ],
    [
      "pointermove",
      (event: PointerEvent) => {
        gestures.point(at(event));
        const before = pointersOnScreen.get(event.pointerId);
        if (!before) return;
        if (pointerTaken(event.pointerId)) {
          leftPage(event);
          return;
        }
        if (pulled(event)) return;
        const now = onScreen(event);
        const other = [...pointersOnScreen].find(([id]) => id !== event.pointerId)?.[1];
        pointersOnScreen.set(event.pointerId, now);
        fingersMoved(event.timeStamp);
        if (!other) {
          if (drag?.pointerId === event.pointerId) dragged(drag, now, event.timeStamp);
          else panned({ x: now.x - before.x, y: now.y - before.y });
          return;
        }
        const apart = distance(before, other);
        if (apart === 0) return;
        const from = midpoint(before, other);
        const to = midpoint(now, other);
        const factor = distance(now, other) / apart;
        if (Math.abs(factor - 1) > spreadChangeThatZooms) touch.zoomed = true;
        touch.moved = true;
        gestures.zoom(
          factor,
          at({ clientX: from.x, clientY: from.y }),
          { x: to.x - from.x, y: to.y - from.y },
          event.timeStamp,
        );
      },
    ],
    [
      "pointerup",
      (event: PointerEvent) => {
        if (pointerTaken(event.pointerId)) {
          if (pointersOnScreen.has(event.pointerId)) leftPage(event);
          return;
        }
        const lifted = pointersOnScreen.delete(event.pointerId);
        if (pointersOnScreen.size === 0) {
          const velocity = lifted ? touch.glidesAt(event.timeStamp) : null;
          gestures.hold(false);
          gestures.letGo(event.timeStamp);
          if (velocity) gestures.glide(velocity);
        } else if (lifted) {
          fingersChanged(event.timeStamp);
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
    ["pointercancel", leftPage],
    [
      "lostpointercapture",
      (event: PointerEvent) => {
        if (event.target === element && pointersOnScreen.has(event.pointerId)) leftPage(event);
      },
    ],
    [
      "wheel",
      (event: WheelEvent) => {
        event.preventDefault();
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
        const delta = { x: event.deltaX * unit, y: event.deltaY * unit };
        if (event.ctrlKey || event.metaKey) {
          if (!wheelZooming) gestures.pinches();
          gestures.zoom(2 ** (-delta.y / 200), at(event), still, event.timeStamp);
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
        gestures.zoom(event.scale / gestureScale, at(event), still, event.timeStamp);
        gestureScale = event.scale;
        wheelZoomed();
      },
    ],
  ];

  const keys: [string, (event: never) => void][] = [
    [
      "keydown",
      (event: KeyboardEvent) => {
        if (event.code !== "Space" || !over || editable(event.target)) return;
        const target = event.target;
        if (target !== document.body && !(target instanceof Node && element.contains(target))) {
          return;
        }
        event.preventDefault();
        spaceHeld = true;
        cursor();
      },
    ],
    [
      "keyup",
      (event: KeyboardEvent) => {
        if (event.code !== "Space") return;
        spaceHeld = false;
        cursor();
      },
    ],
    [
      "blur",
      () => {
        spaceHeld = false;
        cursor();
      },
    ],
  ];

  element.style.touchAction = "none";
  element.style.userSelect = "none";
  for (const [type, listener, options] of listeners) {
    element.addEventListener(type, listener as EventListener, options);
  }
  for (const [type, listener] of keys) window.addEventListener(type, listener as EventListener);
  return () => {
    if (lastTap) clearTimeout(lastTap.waiting);
    if (wheelZooming) clearTimeout(wheelZooming);
    for (const [type, listener, options] of listeners) {
      element.removeEventListener(type, listener as EventListener, options);
    }
    for (const [type, listener] of keys)
      window.removeEventListener(type, listener as EventListener);
    element.style.cursor = "";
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
