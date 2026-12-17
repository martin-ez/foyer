import type { PageSize } from "@foyer/shared";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Dimensions,
  type GestureResponderEvent,
  type HostInstance,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  PanResponder,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { Canvas, Group } from "react-native-skia";
import { type PageRest, SharpZoomView } from "../../modules/foyer-ink";
import { reducingMotion } from "../design/motion";
import { onSurface, unseen } from "../design/styles";
import { boxShadow, colours, depth, pageZoom, sizes, turnedPages } from "../design/tokens";
import { fingerOf } from "../design/touches";
import { handleDevLink } from "../shell/dev-links";
import { type Bound, PageDrawing, type Ruling } from "./page-drawing";
import { usePageFitting } from "./page-fit";
import { usePageMap } from "./page-map";
import { PageScale, SheetRoom, SheetScale, ShownPart } from "./page-scale";
import { swipeAfterPoints } from "./page-turn";
import { LeafComingBack, TurningLeaf, UnderTheLeaf, usePageTurning } from "./page-turning";
import { changesPaper, type PaperWay, paperWayOf, usePaperChange } from "./paper-change";
import { pullAfterPoints, usePaperPull } from "./paper-pull";
import {
  cleared,
  layerDrawn,
  needsSharpLayer,
  noSharpLayers,
  type Rest,
  restedAt,
  SharpDrawing,
  type SharpLayer,
} from "./sharp-layers";
import {
  type Desk,
  deskMargin,
  type Fit,
  fitsAcross,
  largerThanDesk,
  openingCamera,
  openingScale,
  type PagePart,
  type Point,
  partShown,
  roomBeside,
  roomForPen,
  type Size,
  shownPart,
  spreadSlop,
  zoomLimits,
} from "./sheet-camera";
import type { DrawnLayer } from "./stacking";
import { tapSlop } from "./sticker-drag";
import { useWriting, type Writing, WritingContext } from "./writing";

const topSlop = 0.5;

const edgeSlop = 1;

const stillAfterLifting = 120;

/** A page on the desk, fitted as its layout asks, in a view iOS zooms and moves as one sheet. From
 *  its fitted size, two fingers move between papers where its view lets them. A touch that moves
 *  or zooms it isn't a tap, and a drag down from its top pulls off a paper it lies on. */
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
  /** Called with each touch on the page, in points from its top-left corner. */
  onPoint?: (at: Point) => void;
  /** Called when the page itself is tapped, rather than something on it, in points from its
   *  top-left corner. */
  onTap?: (at: Point) => void;
  /** Called when the paper is tapped twice, not something on it or its strip, in its points, where
   *  a double tap would otherwise zoom it, as one still does on its desk and strip. A single tap
   *  then waits to see whether a second follows. */
  onDoubleTap?: (at: Point) => void;
  /** Views above the page, laid out in its own points. Only those that ask for touches, such as
   *  stickers, take them. Those with a `zIndex` stack with `layers` by it. */
  children?: ReactNode;
  /** Skia elements drawn on the page above what's printed on it, in its own points, such as its
   *  ink and text, each layer in a canvas stacked among `children` at its level. */
  layers?: readonly DrawnLayer[];
  /** A view over the whole page, laid out in its own points, that takes the Apple Pencil. */
  pencil?: ReactNode;
  /** Views a view draws around the page and over it rather than on it, such as the hours beside a
   *  day and the line of now, laid out in the page's points, sized for the screen by
   *  `useSheetScale` as the page last came to rest. They take no touches. */
  around?: ReactNode;
  /** Controls laid over the page, above everything on it, such as its paper button: laid out in
   *  its points and sized for the screen by `useSheetScale`, as `around` is, and taking the touches
   *  they ask for before the page does. */
  controls?: ReactNode;
}) {
  const { fit: fitBy, aside, across, down, from, margin, onFitted, spread } = usePageFitting();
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
  const between = useRef<PaperWay | null>(null);
  const decides = useRef(false);
  const fingersAt = useRef<Point | null>(null);
  const sheetView = useRef<HostInstance>(null);
  const deskView = useRef<HostInstance>(null);
  const doubleTapping = useRef(onDoubleTap);
  doubleTapping.current = onDoubleTap;
  const deskTap = useRef<{ from: Point; last: { at: Point; time: number } | null }>({
    from: { x: 0, y: 0 },
    last: null,
  });
  const onDesk = useRef(false);
  const sized = useRef(size);
  sized.current = size;
  const { width: pageWidth, height: pageHeight } = size;
  const [laidOut, setLaidOut] = useState<Size | null>(null);
  const view = useMemo<Desk | null>(
    () => laidOut && { ...laidOut, aside, across, down, from, margin },
    [laidOut, aside, across, down, from, margin],
  );
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setLaidOut({ width, height });
  };
  const limits = view && zoomLimits(view, size);
  const scroll = useRef<ScrollViewInstance>(null);
  const shownView = useRef(view);
  shownView.current = view;
  const fit = view ? openingScale(view, size, fitBy) : 0;
  const spreadTo =
    spread && size.width > 0 && spread.width > spread.smallest + spreadSlop
      ? spread.width / size.width
      : null;
  const byLayout = spread?.byLayout ?? true;
  const followed = useRef(false);
  useEffect(() => {
    if (spreadTo === null || !view || (!byLayout && followed.current)) return;
    followed.current = true;
    const now = zoomed.current ?? fitted.current;
    if (Math.abs(now - spreadTo) * size.width < spreadSlop) return;
    const desk = { width: view.width, height: view.height };
    const top = Math.max(0, shownFrom.current) / now;
    zoomTo(
      scroll.current,
      partShown(desk, spreadTo, { x: size.width / 2, y: top + desk.height / spreadTo / 2 }),
      false,
    );
  }, [spreadTo, byLayout, size.width, view]);
  useEffect(() => {
    const shown = shownView.current;
    if (!(fit > 0) || !shown) return;
    const spread = spreading.current;
    if (spread && (!spread.byLayout || spread.width > spread.smallest + spreadSlop)) return;
    followed.current = true;
    const page = { width: pageWidth, height: pageHeight };
    zoomTo(scroll.current, fittedPart({ ...shown, from }, page, fit, fitBy), false);
  }, [fit, fitBy, pageWidth, pageHeight, from]);
  const opening = view ? openingCamera(view, size, fitBy) : null;
  const left = opening?.x ?? 0;
  const top = opening?.y ?? 0;
  const deskHeight = view?.height ?? 0;
  useEffect(() => {
    if (fit > 0) onFitted?.({ width: size.width * fit, left, top, deskHeight });
  }, [fit, size.width, left, top, deskHeight, onFitted]);
  const fitted = useRef(1);
  fitted.current = fit || 1;
  const zoomed = useRef<number | null>(null);
  const scale = useCallback(() => zoomed.current ?? fitted.current, []);
  const shownFrom = useRef(0);
  const shownAcross = useRef(0);
  const map = usePageMap();
  const zoomedIn = () => {
    const spread = spreading.current;
    const zoom = zoomed.current ?? fitted.current;
    return spread !== undefined && zoom * sized.current.width >= spread.edge - spreadSlop;
  };
  const cameraNow = useCallback(
    () => ({
      x: -shownAcross.current,
      y: -shownFrom.current,
      scale: zoomed.current ?? fitted.current,
    }),
    [],
  );
  const shownNow = useCallback(() => {
    const shown = shownView.current;
    return shown ? shownPart(cameraNow(), shown) : null;
  }, [cameraNow]);
  const tellMap = () => {
    const shown = shownView.current;
    if (!map || !shown) return;
    const camera = cameraNow();
    map.follow(
      shownPart(camera, shown),
      sized.current,
      zoomedIn() && largerThanDesk(camera, shown, sized.current),
    );
  };
  const mapping = useRef(tellMap);
  mapping.current = tellMap;
  useEffect(
    () =>
      map?.movesWith((at) => {
        const shown = shownView.current;
        if (!shown) return;
        const zoom = zoomed.current ?? fitted.current;
        const to = offsetWithin(
          { x: at.x * zoom - shown.width / 2, y: at.y * zoom - shown.height / 2 },
          shown,
          sized.current,
          zoom,
        );
        scroll.current?.scrollTo({ ...to, animated: false });
      }),
    [map],
  );
  const makeRoom = useRef<(lifted: Point) => void>(() => {});
  makeRoom.current = (lifted) => {
    const shown = shownView.current;
    if (!shown || !zoomedIn()) return;
    const zoom = zoomed.current ?? fitted.current;
    const from = { x: shownAcross.current, y: shownFrom.current };
    const by = roomForPen(shown, { x: lifted.x * zoom - from.x, y: lifted.y * zoom - from.y });
    const to = offsetWithin({ x: from.x - by.x, y: from.y - by.y }, shown, sized.current, zoom);
    if (Math.hypot(to.x - from.x, to.y - from.y) < spreadSlop) return;
    scroll.current?.scrollTo({ ...to, animated: !reducingMotion() });
  };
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
  const fingers = useRef<{ on: boolean; still: ReturnType<typeof setTimeout> | null }>({
    on: false,
    still: null,
  });
  const fittedNow = () => {
    const spread = spreading.current;
    if (spread && !(spread.byLayout && spread.width <= spread.smallest + spreadSlop)) return false;
    const zoom = zoomed.current ?? fitted.current;
    return Math.abs(zoom - fitted.current) * sized.current.width <= spreadSlop;
  };
  const lettingGo = useCallback(() => {
    const held = fingers.current;
    if (held.still) clearTimeout(held.still);
    held.still = null;
    if (!held.on) return;
    held.on = false;
    decides.current = false;
    const way = between.current;
    if (!way) {
      spreading.current?.onLetGo(performance.now());
      return;
    }
    const layBack = () => {
      between.current = null;
      const shown = shownView.current;
      if (shown)
        zoomTo(scroll.current, fittedPart(shown, sized.current, fitted.current, fitBy), true);
    };
    const page = sized.current;
    const change = changing.current;
    const width = (zoomed.current ?? fitted.current) * page.width;
    if (!change || !changesPaper(way, fitted.current * page.width, width)) {
      layBack();
      return;
    }
    sheetView.current?.measureInWindow((x, y, width, height) => {
      const shown = { x, y, width, height };
      const scale = page.width > 0 ? width / page.width : 0;
      const at = fingersAt.current;
      const onPage =
        at && scale > 0
          ? { x: (at.x - x) / scale, y: (at.y - y) / scale }
          : { x: page.width / 2, y: page.height / 2 };
      const moved = way === "gather" ? change.gather(shown) : change.open(onPage, shown);
      if (!moved) layBack();
    });
  }, [fitBy]);
  useEffect(
    () => () => {
      if (fingers.current.still) clearTimeout(fingers.current.still);
    },
    [],
  );
  useEffect(() => {
    if (!__DEV__) return;
    return handleDevLink("zoom", (params) => {
      if (params.get("fingers") === "1") {
        fingers.current.on = true;
        spreading.current?.onCatch();
      }
      zoomWhenAsked(scroll.current, shownView.current, params);
    });
  }, []);
  const followZoom = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { zoomScale, contentOffset } = nativeEvent;
    if (zoomScale !== undefined && zoomScale > 0) zoomed.current = zoomScale;
    shownFrom.current = contentOffset.y;
    shownAcross.current = contentOffset.x;
    mapping.current();
    const held = fingers.current;
    if (held.still) {
      clearTimeout(held.still);
      held.still = setTimeout(lettingGo, stillAfterLifting);
    }
    const factor = zoomScale !== undefined && zoomScale > 0 ? zoomScale / fitted.current : 1;
    const change = changing.current;
    if (decides.current && change && Math.abs(factor - 1) * sized.current.width > spreadSlop) {
      decides.current = false;
      const way = paperWayOf(change, factor);
      if (way === "gather" || way === "open") between.current = way;
    }
    if (between.current) return;
    const spread = spreading.current;
    if (!spread || !held.on || !followed.current || zoomScale === undefined || !(zoomScale > 0)) {
      return;
    }
    const width = zoomScale * sized.current.width;
    const spreads =
      width > spread.smallest + spreadSlop || spread.width > spread.smallest + spreadSlop;
    if (spreads && Math.abs(width - spread.width) > spreadSlop)
      spread.onWidth(width, performance.now());
  };
  const followFingers = ({ nativeEvent }: GestureResponderEvent) => {
    const [one, two] = nativeEvent.touches;
    if (one && two) {
      fingersAt.current = { x: (one.pageX + two.pageX) / 2, y: (one.pageY + two.pageY) / 2 };
    }
    const { from } = deskTap.current;
    if (two || (one && Math.hypot(one.pageX - from.x, one.pageY - from.y) >= tapSlop)) {
      onDesk.current = false;
    }
  };
  const touchedDown = (event: GestureResponderEvent) => {
    const { touches } = event.nativeEvent;
    const [only] = touches;
    onDesk.current = touches.length === 1 && only !== undefined;
    if (only) deskTap.current.from = { x: only.pageX, y: only.pageY };
    const held = fingers.current;
    if (held.still) clearTimeout(held.still);
    held.still = null;
    held.on = touches.length > 0;
    if (touches.length === 2 && !between.current) {
      decides.current = changing.current !== null && fittedNow();
    }
    followFingers(event);
    spreading.current?.onCatch();
  };
  const lifted = ({ nativeEvent }: GestureResponderEvent) => {
    if (nativeEvent.touches.length === 0 && onDesk.current) {
      onDesk.current = false;
      tappedDesk(deskTap.current.from, nativeEvent.timestamp);
    }
    const held = fingers.current;
    if (nativeEvent.touches.length > 0 || !held.on) return;
    if (held.still) clearTimeout(held.still);
    held.still = setTimeout(lettingGo, stillAfterLifting);
  };
  const pull = usePaperPull();
  const pulling = useRef(pull);
  pulling.current = pull;
  const sheet = { width: size.width, height: size.height };
  const turned = bound?.turned;
  const paper = useMemo(() => paperOnDesk(turned), [turned]);
  const [sharp, setSharp] = useState(noSharpLayers);
  const rested = useCallback(
    ({ nativeEvent }: { nativeEvent: PageRest }) => {
      setSharp((before) => restedAt(before, nativeEvent));
      lettingGo();
    },
    [lettingGo],
  );
  const drawnLayer = useCallback((key: number) => {
    setSharp((before) => layerDrawn(before, key));
  }, []);
  useEffect(() => {
    if (!sharp.rest || needsSharpLayer(sharp.rest) || sharp.layers.length === 0) return;
    return afterPresenting(() => setSharp(cleared));
  }, [sharp]);
  const page = useMemo(
    () => <PageDrawing size={size} ruling={ruling} bound={bound} />,
    [size, ruling, bound],
  );
  const swipeOrPull = useMemo(() => {
    let fromTop = false;
    let swiping = false;
    let edges = { left: false, right: false };
    const width = () =>
      Math.min(sized.current.width * scale(), shownView.current?.width ?? Number.POSITIVE_INFINITY);
    const swipes = (dx: number, dy: number, x0: number) => {
      const shown = shownView.current;
      if (
        latestTurning.current?.swipes !== true ||
        shown === null ||
        !(Math.abs(dx) > swipeAfterPoints) ||
        !(Math.abs(dx) > Math.abs(dy))
      ) {
        return false;
      }
      const screen = Dimensions.get("window").width;
      const fromEdge = x0 <= sizes.edgeSwipe || x0 >= screen - sizes.edgeSwipe;
      if (latestWriting.current?.writing()) return fromEdge;
      return (
        fromEdge || fitsAcross(shown, sized.current, scale()) || (dx > 0 ? edges.left : edges.right)
      );
    };
    const pulls = (dx: number, dy: number) =>
      pulling.current !== null && fromTop && dy > pullAfterPoints && dy > Math.abs(dx);
    const letGo = ({ nativeEvent }: GestureResponderEvent) => {
      if (swiping) latestTurning.current?.letGo(nativeEvent.timestamp);
      else pulling.current?.letGo(nativeEvent.timestamp);
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        fromTop = shownFrom.current <= topSlop;
        const shown = shownView.current;
        edges = {
          left: shownAcross.current <= -(shown?.aside ?? 0) + edgeSlop,
          right:
            shown !== null &&
            shownAcross.current >= sized.current.width * scale() - shown.width - edgeSlop,
        };
        const turning = latestTurning.current;
        swiping = turning?.swipes === true && turning.catches();
        return swiping;
      },
      onMoveShouldSetPanResponderCapture: (_, { dx, dy, x0, numberActiveTouches }) => {
        if (numberActiveTouches !== 1) return false;
        swiping = swipes(dx, dy, x0);
        return swiping || pulls(dx, dy);
      },
      onPanResponderGrant: (event) => {
        const { dx, dy, since } = fingerOf(event);
        const time = event.nativeEvent.timestamp;
        if (swiping) latestTurning.current?.hold(width(), dx, time, since);
        else pulling.current?.hold(dy, time, since);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (event) => {
        const { dx, dy } = fingerOf(event);
        const time = event.nativeEvent.timestamp;
        if (swiping) latestTurning.current?.follow(dx, time);
        else pulling.current?.follow(dy, time);
      },
      onPanResponderRelease: letGo,
      onPanResponderTerminate: letGo,
    });
  }, [scale]);
  const frame = view && fit > 0 ? { camera: openingCamera(view, size, fitBy), size } : null;
  const gathersFromHere =
    change?.gathers === true &&
    (!spread || (spread.byLayout && spread.width <= spread.smallest + spreadSlop));
  const touched = ({ nativeEvent }: GestureResponderEvent) => {
    const at = { x: nativeEvent.locationX, y: nativeEvent.locationY };
    if (at.x >= 0 && at.y >= 0 && at.x <= size.width && at.y <= size.height) onPoint?.(at);
  };
  const tapFrom = useRef<Point | null>(null);
  const lastTap = useRef<{ at: Point; time: number; waiting: ReturnType<typeof setTimeout> }>(null);
  useEffect(
    () => () => {
      if (lastTap.current) clearTimeout(lastTap.current.waiting);
    },
    [],
  );
  const tapping = useRef(onTap);
  tapping.current = onTap;
  const tappedDesk = (at: Point, time: number) => {
    const spread = spreading.current;
    if (!spread) return;
    sheetView.current?.measureInWindow((x, y, width, height) => {
      if (at.x >= x && at.y >= y && at.x <= x + width && at.y <= y + height) return;
      const last = deskTap.current.last;
      if (last && twice(last, at, time)) {
        deskTap.current.last = null;
        spreading.current?.onDoubleTap();
        return;
      }
      deskTap.current.last = { at, time };
    });
  };
  const doubleTapped = (at: Point, onPage: Point) => {
    const spread = spreading.current;
    const sticks = doubleTapping.current;
    const covered = spread?.covered ?? 0;
    if (!sticks) spread?.onDoubleTap();
    else if (covered <= 0) sticks(onPage);
    else {
      deskView.current?.measureInWindow((_x, y) => {
        if (at.y - y < covered) spreading.current?.onDoubleTap();
        else doubleTapping.current?.(onPage);
      });
    }
  };
  const tapped = ({ nativeEvent }: GestureResponderEvent) => {
    const from = tapFrom.current;
    tapFrom.current = null;
    if (!from || Math.hypot(nativeEvent.pageX - from.x, nativeEvent.pageY - from.y) >= tapSlop) {
      return;
    }
    const onPage = { x: nativeEvent.locationX, y: nativeEvent.locationY };
    const spread = spreading.current;
    if (!spread && !doubleTapping.current) {
      onTap?.(onPage);
      return;
    }
    const at = { x: nativeEvent.pageX, y: nativeEvent.pageY };
    const last = lastTap.current;
    if (last && twice(last, at, nativeEvent.timestamp)) {
      clearTimeout(last.waiting);
      lastTap.current = null;
      doubleTapped(at, onPage);
      return;
    }
    if (last) clearTimeout(last.waiting);
    const waiting = setTimeout(() => {
      lastTap.current = null;
      tapping.current?.(onPage);
    }, pageZoom.doubleTap);
    lastTap.current = { at, time: nativeEvent.timestamp, waiting };
  };

  return (
    <View
      ref={deskView}
      style={styles.desk}
      onLayout={onLayout}
      onTouchStart={touchedDown}
      onTouchMove={followFingers}
      onTouchEnd={lifted}
      accessibilityLabel={label}
      {...(turning?.swipes || pull ? swipeOrPull.panHandlers : null)}
    >
      <UnderTheLeaf turning={turning} frame={frame} />
      <TurningLeaf turning={turning} frame={frame}>
        {limits && limits.smallest > 0 ? (
          <ScrollView
            ref={scroll}
            style={turning ? styles.fill : styles.desk}
            directionalLockEnabled={turning?.swipes}
            bounces={false}
            contentContainerStyle={sheet}
            minimumZoomScale={
              (spread && size.width > 0 ? spread.smallest / size.width : limits.smallest) *
              (gathersFromHere ? pageZoom.gathered : 1)
            }
            maximumZoomScale={
              spread && size.width > 0 ? spread.largest / size.width : limits.largest
            }
            contentInset={aside ? { left: aside } : undefined}
            centerContent
            bouncesZoom
            keyboardShouldPersistTaps="handled"
            onScroll={followZoom}
            scrollEventThrottle={16}
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
          >
            <View
              ref={sheetView}
              style={[sheet, ruling?.sheets ? null : paper]}
              onTouchStart={touched}
              onTouchMove={touched}
            >
              <View
                style={sheet}
                onStartShouldSetResponder={() =>
                  onTap !== undefined || onDoubleTap !== undefined || spread !== undefined
                }
                onResponderGrant={({ nativeEvent }) => {
                  tapFrom.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
                }}
                onResponderRelease={tapped}
                onResponderTerminate={() => {
                  tapFrom.current = null;
                }}
              >
                <Canvas style={sheet}>{page}</Canvas>
              </View>
              {sharp.layers.map((layer) => (
                <SharpCanvas key={layer.key} layer={layer} onDrawn={drawnLayer}>
                  {page}
                </SharpCanvas>
              ))}
              <View style={[sheet, styles.above]}>
                <PageScale value={scale}>
                  <ShownPart value={shownNow}>
                    <SheetScale value={sharp.rest?.zoom ?? (fit || 1)}>{children}</SheetScale>
                  </ShownPart>
                </PageScale>
                {layers.map(({ level, drawn }) => (
                  <View key={level} style={[sheet, styles.layer, { zIndex: level }]}>
                    <DrawnOnSheet drawn={drawn} sheet={sheet} sharp={sharp} />
                  </View>
                ))}
              </View>
              {around ? (
                <View style={[sheet, styles.over, styles.untouched]}>
                  <SheetScale value={sharp.rest?.zoom ?? (fit || 1)}>
                    <SheetRoom value={roomAtRest(sharp.rest, view, size, fitBy)}>
                      {around}
                    </SheetRoom>
                  </SheetScale>
                </View>
              ) : null}
              <SharpZoomView style={[sheet, styles.over]} onRest={rested} />
              {pencil ? (
                <View style={[sheet, styles.over]}>
                  <WritingContext value={sheetWriting}>{pencil}</WritingContext>
                </View>
              ) : null}
              {controls ? (
                <View style={[sheet, styles.over]}>
                  <SheetScale value={sharp.rest?.zoom ?? (fit || 1)}>{controls}</SheetScale>
                </View>
              ) : null}
            </View>
          </ScrollView>
        ) : null}
      </TurningLeaf>
      <LeafComingBack turning={turning} frame={frame} />
      {__DEV__ && sharp.rest ? <RestForChecks page={size} rest={sharp.rest} /> : null}
    </View>
  );
}

const noLayers: readonly DrawnLayer[] = [];

function twice(last: { at: Point; time: number }, at: Point, time: number): boolean {
  return (
    time - last.time < pageZoom.doubleTap &&
    Math.hypot(at.x - last.at.x, at.y - last.at.y) < tapSlop * 4
  );
}

function DrawnOnSheet({
  drawn,
  sheet,
  sharp,
}: {
  drawn: ReactNode;
  sheet: Size;
  sharp: { layers: readonly SharpLayer[]; inkHiddenIn: Rest | null };
}) {
  const hidden = sharp.inkHiddenIn;
  const soft = useMemo(() => {
    if (!hidden) return drawn;
    const { x, y, width, height } = hidden;
    return (
      <Group clip={{ x, y, width, height }} invertClip>
        {drawn}
      </Group>
    );
  }, [drawn, hidden]);
  return (
    <>
      <Canvas style={sheet}>{soft}</Canvas>
      {sharp.layers.map((layer) => (
        <SharpCanvas key={layer.key} layer={layer}>
          {drawn}
        </SharpCanvas>
      ))}
    </>
  );
}

function offsetWithin(wanted: Point, view: Desk, page: PageSize, zoom: number): Point {
  const within = (at: number, least: number, most: number) =>
    Math.min(Math.max(least, most), Math.max(least, at));
  return {
    x: within(wanted.x, -(view.aside ?? 0), page.width * zoom - view.width),
    y: within(wanted.y, 0, page.height * zoom - view.height),
  };
}

function fittedPart(view: Desk, size: PageSize, fit: number, fitBy: Fit): PagePart {
  const margin = view.margin ?? deskMargin;
  const top = view.height / fit / 2 - margin / fit;
  const fromLeft = {
    x: (view.width / 2 - Math.max(margin, view.aside ?? 0)) / fit + (view.from ?? 0),
    y: top,
  };
  const middle =
    fitBy === "width"
      ? view.across
        ? fromLeft
        : { x: size.width / 2, y: top }
      : fitBy === "height"
        ? fromLeft
        : { x: size.width / 2, y: size.height / 2 };
  return partShown(view, fit, middle);
}

function roomAtRest(rest: Rest | null, view: Desk | null, page: PageSize, fit: Fit) {
  if (!view) return { width: 0, at: 0 };
  const camera = rest
    ? { x: -rest.x * rest.zoom, y: -rest.y * rest.zoom, scale: rest.zoom }
    : openingCamera(view, page, fit);
  return roomBeside(camera, view);
}

function paperOnDesk(turned: number | undefined): ViewStyle {
  if (turned === undefined) return onSurface;
  return { boxShadow: boxShadow([...turnedPages(turned), ...depth.page]) };
}

function RestForChecks({ page, rest }: { page: PageSize; rest: Rest }) {
  const read = { ...rest, page: { width: page.width, height: page.height } };
  return (
    <Text testID="page-rest" numberOfLines={1} style={styles.forChecks}>
      {JSON.stringify(read)}
    </Text>
  );
}

function SharpCanvas({
  layer: { key, rest, drawn },
  onDrawn,
  children,
}: {
  layer: SharpLayer;
  onDrawn?: (key: number) => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (drawn || !onDrawn) return;
    return afterPresenting(() => onDrawn(key));
  }, [key, drawn, onDrawn]);
  const style = useMemo(() => placementOf(rest), [rest]);
  const drawing = useMemo(
    () => <SharpDrawing rest={rest}>{children}</SharpDrawing>,
    [rest, children],
  );
  return <Canvas style={style}>{drawing}</Canvas>;
}

function placementOf({ x, y, width, height, zoom }: Rest): ViewStyle {
  return {
    position: "absolute",
    left: 0,
    top: 0,
    width: width * zoom,
    height: height * zoom,
    pointerEvents: "none",
    transformOrigin: [0, 0, 0],
    transform: [{ translateX: x }, { translateY: y }, { scale: 1 / zoom }],
  };
}

function afterPresenting(then: () => void): () => void {
  const timer = setTimeout(then, presentedAfter);
  return () => clearTimeout(timer);
}

const presentedAfter = 150;

function zoomWhenAsked(
  scroll: ScrollViewInstance | null,
  view: Size | null,
  params: URLSearchParams,
) {
  const read = (name: string) => (params.has(name) ? Number(params.get(name)) : Number.NaN);
  const [scale, x, y] = [read("scale"), read("x"), read("y")];
  if (!scroll || !view || !(scale > 0) || !Number.isFinite(x) || !Number.isFinite(y)) {
    console.error(`Zooming needs a scale, an x and a y, but got "${params}".`);
    return;
  }
  zoomTo(scroll, partShown(view, scale, { x, y }), params.get("animated") === "1");
}

function zoomTo(scroll: ScrollViewInstance | null, part: PagePart, animated: boolean) {
  scroll?.scrollResponderZoomTo({ ...part, animated }, animated);
}

const styles = StyleSheet.create({
  desk: { flex: 1, backgroundColor: colours.surface },
  fill: { flex: 1 },
  above: { position: "absolute", left: 0, top: 0, pointerEvents: "box-none" },
  layer: { position: "absolute", left: 0, top: 0, pointerEvents: "none" },
  over: { position: "absolute", left: 0, top: 0, pointerEvents: "box-none" },
  untouched: { pointerEvents: "none" },
  forChecks: { ...unseen, position: "absolute", left: 0, right: 0, top: 0, height: 2 },
});
