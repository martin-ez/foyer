import { type Box, calendarLayout, firstDayOfWeek, type PageSize } from "@foyer/shared";
import { createContext, type ReactNode, use, useEffect, useMemo, useRef, useState } from "react";
import { Animated, type HostInstance, Platform, StyleSheet, View } from "react-native";
import { afterNextPaint, moveAt, reducingMotion, useReduceMotion } from "../design/motion";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { holdMoving } from "../design/stillness";
import { clipped } from "../design/styles";
import { paces, travelPace } from "../design/tokens";
import { addDays } from "../page/calendar-date";
import { pageIdOf, sizeOf } from "../page/open-page";
import {
  type FittedPage,
  PageFitContext,
  type PageFitting,
  usePageFitting,
} from "../page/page-fit";
import {
  type PageTurning,
  PageTurningContext,
  UnderTheLeaf,
  usePageTurning,
} from "../page/page-turning";
import { useHousehold } from "../shell/household";
import {
  type CalendarMove,
  calendarMove,
  carried,
  type Moved,
  onScreen,
  outMilliseconds,
  type Rect,
  unmoved,
} from "./calendar-moves";
import { type CalendarSpan, type CalendarView, calendarPage } from "./calendar-view";

const useNativeDriver = Platform.OS !== "web";

const measureWithinMilliseconds = 200;

const startWithinMilliseconds = 600;

const landWithinMilliseconds = 500;

type Zoom =
  | { kind: "in"; from: Rect; date: string }
  | { kind: "out"; area: Rect; date: string; span: CalendarSpan };

type PaperOnScreen = {
  measure: (date: string, then: (paper: Rect, day: Rect | null) => void) => void;
};

/** How the views of the Calendar move, from `useCalendarMoves`. */
export type Moves = {
  /** How far the view's papers lie to the right, in their own widths: the next slides in from 1 to
   *  0, and the shown one out from 0 to -1, or the other way for an earlier one. */
  along: Motion;
  /** How far the new view has grown or shrunk into place, from 0 to 1, at rest. */
  zoom: Animated.Value;
  zooming: Zoom | null;
  /** How far the shown page has turned over to the next one, from 0 to 1. */
  turn: Animated.Value;
  /** The shown page turning over to the next view's, from the start of the turn until that view's
   *  page lies open in its place. */
  turning: PageTurn | null;
  /** How much the next page's rules show where the shown page lay, once it has turned over. */
  ruled: Animated.Value;
  /** Whether the papers dissolve in place rather than move, as with Reduce Motion on, unless a
   *  finger moves them. */
  dissolves: boolean;
  ahead: (view: CalendarView) => CalendarView;
  /** Starts `zoom` from where the new view's paper says it starts, unless it has started without
   *  it, and gives whether it did. */
  start: (zoom: Zoom) => boolean;
  /** Adds the view's paper, and gives what takes it away. */
  paper: (paper: PaperOnScreen) => () => void;
  /** Hears that a paper has been laid out on the screen, so that one moving along slides in only
   *  once it's drawn. */
  laid: (paper: PaperOnScreen) => void;
  /** Holds the papers a finger has moved `share` of their widths sideways, to the right when it's
   *  more than 0. Showing another view lets them go on from there. */
  follow: (share: number) => void;
  /** Lets go of the papers a finger held, back into place. */
  release: () => void;
  /** Starts the next move to another span from `rect`, where two fingers let go of the paper: the
   *  page they gathered, or the day they opened. */
  from: (rect: Rect) => void;
};

/** A page turning over to `view`'s: turning, then `turned` while that view's page is drawn under its
 *  rules, then `lying` open as the rules fade from over it. */
export type PageTurn = { view: CalendarView; stage: "turning" | "turned" | "lying" };

const MovesContext = createContext<Moves | null>(null);

/** Moves the Calendar from the view `shown` to the next one as `go` is told, in every view that
 *  lays its papers in `Moving` and `MovingPaper` under `moves`, then calls `show` where the move
 *  says. Told to turn over, as Foyer opens on a new day, the shown page turns over instead. */
export function useCalendarMoves(
  shown: CalendarView,
  wide: boolean,
): {
  go: (next: CalendarView, show: () => void, turnOver?: boolean) => void;
  moves: Moves;
} {
  const [zooming, setZooming] = useState<Zoom | null>(null);
  const [turning, setTurning] = useState<PageTurn | null>(null);
  const [fingered, setFingered] = useState(false);
  const dissolves = useReduceMotion() && !fingered;
  const latest = useRef({ shown, wide });
  latest.current = { shown, wide };
  const [mover] = useState(() => new Mover(latest, setZooming, setTurning, setFingered));
  const drawn = drawnKey(shown);
  useEffect(() => mover.drawn(drawn), [mover, drawn]);
  const moves = useMemo<Moves>(
    () => ({
      along: mover.along,
      zoom: mover.zoom,
      zooming,
      turn: mover.turn,
      turning,
      ruled: mover.ruled,
      dissolves,
      ahead: mover.ahead,
      start: mover.start,
      paper: mover.paper,
      laid: mover.laid,
      follow: mover.follow,
      release: mover.release,
      from: mover.from,
    }),
    [mover, zooming, turning, dissolves],
  );
  return { go: mover.go, moves };
}

type Latest = { shown: CalendarView; wide: boolean };

type Going = { view: CalendarView; show: () => void };

type Phase = "rest" | "held" | "out" | "landing" | "in" | "turned";

class Mover {
  readonly along = new Motion(0);
  readonly zoom = new Animated.Value(1);
  readonly turn = new Animated.Value(0);
  readonly ruled = new Animated.Value(0);
  #turningTo: Going | null = null;
  #turnedTo: CalendarView | null = null;
  #phase: Phase = "rest";
  #moving: (() => void) | null = null;
  #heldAt = 0;
  #target: Going | null = null;
  #heading: CalendarView | null = null;
  #papers = new Set<PaperOnScreen>();
  #unlaid = new Set<PaperOnScreen>();
  #drawnYet = false;
  #zooming: Zoom | null = null;
  #zoomStarted = false;
  #waiting: ReturnType<typeof setTimeout> | null = null;
  #landing: ReturnType<typeof setTimeout> | null = null;
  #arrived = "";
  #goes = 0;
  #fingered = false;
  #from: Rect | null = null;
  readonly latest: { current: Latest };
  readonly setZooming: (zoom: Zoom | null) => void;
  readonly setTurning: (turning: PageTurn | null) => void;
  readonly setFingered: (fingered: boolean) => void;

  constructor(
    latest: { current: Latest },
    setZooming: (zoom: Zoom | null) => void,
    setTurning: (turning: PageTurn | null) => void,
    setFingered: (fingered: boolean) => void,
  ) {
    this.latest = latest;
    this.setZooming = setZooming;
    this.setTurning = setTurning;
    this.setFingered = setFingered;
  }

  #movedTo(phase: Phase) {
    this.#phase = phase;
    if (phase !== "rest") this.#moving ??= holdMoving();
    else {
      this.#moving?.();
      this.#moving = null;
    }
  }

  #byFinger(fingered: boolean) {
    if (this.#fingered === fingered) return;
    this.#fingered = fingered;
    this.setFingered(fingered);
  }

  go = (next: CalendarView, show: () => void, turnOver = false) => {
    this.#endTurn();
    const { shown, wide } = this.latest.current;
    const from = this.#from;
    this.#from = null;
    this.#goes += 1;
    const move = calendarMove(this.#heading ?? shown, next, wide || from !== null);
    if (from && move && move.kind !== "along") {
      this.#endAlong();
      this.#endZoom();
      const { date } = next;
      this.#zoomFrom(
        move.kind === "in"
          ? { kind: "in", from, date }
          : { kind: "out", area: from, date, span: shown.span },
      );
      show();
      return;
    }
    if (move?.kind === "along") {
      this.#endZoom();
      if (turnOver && this.#papers.size > 0) {
        this.#endAlong();
        this.#goTurn({ view: next, show });
      } else this.#goAlong({ view: next, show }, move.way);
      return;
    }
    this.#endAlong();
    this.#endZoom();
    if (move === null) show();
    else this.#goZoom({ view: next, show }, move);
  };

  ahead = (view: CalendarView) => {
    const heading = this.#heading;
    const samePaper =
      heading !== null &&
      heading.span === view.span &&
      (heading.page ?? false) === (view.page ?? false);
    return samePaper ? heading : view;
  };

  start = (zoom: Zoom) => {
    if (this.#zooming !== zoom || this.#zoomStarted) return false;
    this.#zoomStarted = true;
    this.#stopWaiting();
    this.zoom.stopAnimation();
    afterNextPaint(() => {
      if (this.#zooming !== zoom) return;
      moveAt(this.zoom, 1, travelPace("in", reducingMotion()), useNativeDriver).start(
        ({ finished }) => {
          if (finished && this.#zooming === zoom) this.#endZoom();
        },
      );
    });
    return true;
  };

  drawn = (view: string) => {
    if (!this.#arriving() || view !== this.#arrived) return;
    this.#drawnYet = true;
    this.#landOnceDrawn();
  };

  paper = (paper: PaperOnScreen) => {
    this.#papers.add(paper);
    return () => {
      this.#papers.delete(paper);
      if (this.#unlaid.delete(paper)) this.#landOnceDrawn();
    };
  };

  laid = (paper: PaperOnScreen) => {
    if (this.#unlaid.delete(paper)) this.#landOnceDrawn();
  };

  from = (rect: Rect) => {
    this.#from = rect;
  };

  follow = (share: number) => {
    if (this.#phase === "out" || this.#arriving()) return;
    this.#byFinger(true);
    this.#movedTo("held");
    this.#heldAt = share;
    this.along.set(share);
  };

  release = () => {
    if (this.#phase !== "held") return;
    this.#settle();
  };

  #goAlong(next: Going, way: 1 | -1) {
    this.#heading = next.view;
    if (this.#phase === "landing") {
      this.#arrive(next, way);
      return;
    }
    this.#target = next;
    if (this.#phase === "out") return;
    const held = this.#phase === "held";
    const from = held ? this.#heldAt : 0;
    if (!held) this.#byFinger(false);
    this.#movedTo("out");
    const pace = { ...paces.alongOut, duration: outMilliseconds(-way * from) };
    this.along.to(-way, pace, ({ finished }) => {
      const target = this.#target;
      if (!finished || this.#phase !== "out" || !target) return;
      this.#target = null;
      this.#arrive(target, way);
    });
  }

  #arrive(next: Going, way: 1 | -1) {
    const { shown, wide } = this.latest.current;
    const move = calendarMove(shown, next.view, wide);
    this.#movedTo("landing");
    this.#arrived = drawnKey(next.view);
    this.#drawnYet = false;
    this.#unlaid = new Set(this.#papers);
    this.along.set(move?.kind === "along" ? move.way : way);
    next.show();
    this.#stopLanding();
    this.#landing = setTimeout(() => this.#land(), landWithinMilliseconds);
  }

  #landOnceDrawn() {
    if (!this.#arriving() || !this.#drawnYet || this.#unlaid.size > 0) return;
    const arrived = this.#arrived;
    afterNextPaint(() => {
      if (this.#arrived === arrived) this.#land();
    });
  }

  #arriving() {
    return this.#phase === "landing" || this.#phase === "turned";
  }

  #land() {
    if (this.#phase === "turned") {
      this.#lieOpen();
      return;
    }
    if (this.#phase !== "landing") return;
    this.#stopLanding();
    this.#settle();
  }

  #stopLanding() {
    if (this.#landing) clearTimeout(this.#landing);
    this.#landing = null;
  }

  #settle() {
    this.#movedTo("in");
    this.along.to(0, paces.alongIn, ({ finished }) => {
      if (!finished || this.#phase !== "in") return;
      this.#movedTo("rest");
      this.#heading = null;
      this.#byFinger(false);
    });
  }

  #goZoom(next: Going, move: CalendarMove) {
    const paper = [...this.#papers].at(-1);
    if (!paper) {
      next.show();
      return;
    }
    const going = this.#goes;
    const show = (zoom: Zoom | null) => {
      if (going !== this.#goes) return;
      this.#goes += 1;
      this.#stopWaiting();
      if (zoom) this.#zoomFrom(zoom);
      next.show();
    };
    const { date } = next.view;
    const span = (this.#heading ?? this.latest.current.shown).span;
    this.#waiting = setTimeout(() => show(null), measureWithinMilliseconds);
    paper.measure(date, (area, day) =>
      show(
        move.kind === "in"
          ? { kind: "in", from: day ?? area, date }
          : { kind: "out", area, date, span },
      ),
    );
  }

  #zoomFrom(zoom: Zoom) {
    this.#zooming = zoom;
    this.#zoomStarted = false;
    this.zoom.stopAnimation();
    this.zoom.setValue(0);
    this.setZooming(zoom);
    this.#waiting = setTimeout(() => this.start(zoom), startWithinMilliseconds);
  }

  #goTurn(next: Going) {
    this.#turningTo = next;
    this.turn.stopAnimation();
    this.turn.setValue(0);
    this.ruled.stopAnimation();
    this.ruled.setValue(1);
    this.setTurning({ view: next.view, stage: "turning" });
    afterNextPaint(() => {
      if (this.#turningTo !== next) return;
      moveAt(this.turn, 1, travelPace("in", reducingMotion()), useNativeDriver).start(
        ({ finished }) => {
          if (finished && this.#turningTo === next) this.#turnedOver(next);
        },
      );
    });
  }

  #turnedOver(next: Going) {
    this.#turningTo = null;
    this.#turnedTo = next.view;
    this.#movedTo("turned");
    this.#arrived = drawnKey(next.view);
    this.#drawnYet = false;
    this.#unlaid = new Set(this.#papers);
    next.show();
    this.setTurning({ view: next.view, stage: "turned" });
    this.#stopLanding();
    this.#landing = setTimeout(() => this.#land(), landWithinMilliseconds);
  }

  #lieOpen() {
    const view = this.#turnedTo;
    this.#stopLanding();
    this.#unlaid.clear();
    this.#movedTo("rest");
    if (!view) return;
    this.setTurning({ view, stage: "lying" });
    moveAt(this.ruled, 0, paces.fade, useNativeDriver).start(({ finished }) => {
      if (!finished || this.#turnedTo !== view) return;
      this.#turnedTo = null;
      this.setTurning(null);
    });
  }

  #endTurn() {
    const turning = this.#turningTo;
    if (!turning && !this.#turnedTo) return;
    this.#turningTo = null;
    this.#turnedTo = null;
    this.turn.stopAnimation();
    this.ruled.stopAnimation();
    if (this.#phase === "turned") {
      this.#stopLanding();
      this.#unlaid.clear();
      this.#movedTo("rest");
    }
    turning?.show();
    this.setTurning(null);
  }

  #stopWaiting() {
    if (this.#waiting) clearTimeout(this.#waiting);
    this.#waiting = null;
  }

  #endZoom() {
    this.#stopWaiting();
    if (this.#zooming === null) return;
    this.#zooming = null;
    this.zoom.stopAnimation();
    this.zoom.setValue(1);
    this.setZooming(null);
  }

  #endAlong() {
    this.#stopLanding();
    this.#unlaid.clear();
    this.along.set(0);
    this.#movedTo("rest");
    this.#target = null;
    this.#heading = null;
    this.#byFinger(false);
  }
}

function drawnKey(view: CalendarView): string {
  return `${view.span} ${view.date} ${view.page ?? false}`;
}

/** Lets the views inside move as `moves` says. */
export function CalendarMoves({ moves, children }: { moves: Moves; children: ReactNode }) {
  return <MovesContext value={moves}>{children}</MovesContext>;
}

/** What gives the view the Calendar is heading to while it moves along, if it's on the same paper as
 *  `view`, or else `view`, so that a step taken meanwhile, such as a quick second tap on an arrow,
 *  goes on from there. */
export function useAhead(): (view: CalendarView) => CalendarView {
  return use(MovesContext)?.ahead ?? same;
}

const same = (view: CalendarView) => view;

/** What starts the Calendar's next move to another span from where two fingers let go of its paper,
 *  and whether it's moving to another span now, as it does on a phone only as fingers move it. */
export function usePinchMoves(): { from: (rect: Rect) => void; zooming: boolean } {
  const moves = use(MovesContext);
  return { from: moves?.from ?? noFrom, zooming: (moves?.zooming ?? null) !== null };
}

const noFrom = () => {};

/** What lets a finger move the papers of the view along, as a phone's list of a day is swiped. */
export function useSwipeAlong(): Pick<Moves, "follow" | "release"> {
  const moves = use(MovesContext);
  return moves ?? noSwipes;
}

const noSwipes = { follow: () => {}, release: () => {} };

/** A part of the Calendar's view that shows its day, week or month, such as a day's list or the
 *  day's page beside a month: it slides off and on as the view moves along, within its own box,
 *  and fades in as the view moves to another span. */
export function Moving({ children }: { children: ReactNode }) {
  const moves = use(MovesContext);
  const [width, setWidth] = useState(0);
  if (!moves) return <View style={styles.fill}>{children}</View>;
  return (
    <View
      style={[styles.fill, styles.clipped]}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
    >
      <MovedView motion={moves.along} look={alongLook(moves, width)} style={styles.fill}>
        <Animated.View style={[styles.fill, grownStyle(moves)]}>{children}</Animated.View>
      </MovedView>
    </View>
  );
}

/** The Calendar's page, `children`, on a page of `size` whose days lie where `dayAt` says. It
 *  slides off and on as the view moves along, and coming from another span it grows out of its
 *  day's box there, or shrinks its day into where that page lay. */
export function MovingPaper({
  size,
  dayAt,
  children,
}: {
  size: PageSize;
  dayAt?: (date: string) => Box | undefined;
  children: ReactNode;
}) {
  const moves = use(MovesContext);
  const outer = usePageFitting();
  const outerTurning = usePageTurning();
  const box = useRef<HostInstance>(null);
  const mine = useRef<PaperOnScreen | null>(null);
  const startedFrom = useRef<Zoom | null>(null);
  const [grows] = useState(() => ({
    x: new Animated.Value(0),
    y: new Animated.Value(0),
    scale: new Animated.Value(1),
  }));
  const [width, setWidth] = useState(0);
  const [fitted, setFitted] = useState<FittedPage | null>(null);
  const latest = useRef({ size, dayAt, fitted });
  latest.current = { size, dayAt, fitted };
  const laid = moves?.laid;
  const fitting = useMemo<PageFitting>(
    () => ({
      ...outer,
      onFitted: (page) => {
        setFitted(page);
        outer.onFitted?.(page);
        if (mine.current) laid?.(mine.current);
      },
    }),
    [outer, laid],
  );

  const register = moves?.paper;
  useEffect(() => {
    if (!register) return;
    const dayOn = (paper: Rect, date: string) => {
      const { size, dayAt, fitted } = latest.current;
      const day = dayAt?.(date);
      return day && fitted ? onScreen(paper, fitted, size, day) : null;
    };
    const paper: PaperOnScreen = {
      measure: (date, then) =>
        box.current?.measureInWindow((x, y, width, height) => {
          const paper = { x, y, width, height };
          then(paper, dayOn(paper, date));
        }),
    };
    mine.current = paper;
    const unregister = register(paper);
    return () => {
      mine.current = null;
      unregister();
    };
  }, [register]);

  const zooming = moves?.zooming ?? null;
  const start = moves?.start;
  const waitsForFit = zooming?.kind === "out" && fitted === null;
  useEffect(() => {
    if (!zooming || startedFrom.current === zooming) return;
    grow(grows, unmoved);
    if (waitsForFit || width === 0) return;
    box.current?.measureInWindow((x, y, width, height) => {
      if (startedFrom.current === zooming) return;
      const rest = { x, y, width, height };
      const { size, dayAt, fitted } = latest.current;
      const day =
        zooming.kind === "out" && dayAt ? spanBox(zooming.span, zooming.date, dayAt) : undefined;
      const moved =
        zooming.kind === "in"
          ? carried(rest, rest, zooming.from)
          : day && fitted
            ? carried(rest, onScreen(rest, fitted, size, day), zooming.area)
            : unmoved;
      if (!start?.(zooming)) return;
      startedFrom.current = zooming;
      grow(grows, moved);
    });
  }, [zooming, waitsForFit, width, start, grows]);

  const turning = useTurningOver(moves) ?? outerTurning;
  const ruledOver = useMemo(() => turning && { ...turning, moving: true }, [turning]);
  const turn = moves?.turning ?? null;
  const content = (
    <PageTurningContext value={turning}>
      <PageFitContext value={fitting}>{children}</PageFitContext>
    </PageTurningContext>
  );
  if (!moves) return <View style={styles.fill}>{content}</View>;
  return (
    <View
      ref={box}
      style={[styles.fill, zooming ? null : styles.clipped]}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
    >
      <MovedView motion={moves.along} look={alongLook(moves, width)} style={styles.fill}>
        <Animated.View style={[styles.fill, grownStyle(moves, grows)]}>
          {content}
          {turn && fitted ? (
            <Animated.View
              style={[styles.over, { opacity: turn.stage === "turning" ? 0 : moves.ruled }]}
            >
              <UnderTheLeaf
                turning={ruledOver}
                frame={{
                  camera: { x: fitted.left, y: fitted.top, scale: fitted.width / size.width },
                  size,
                }}
              />
            </Animated.View>
          ) : null}
        </Animated.View>
      </MovedView>
    </View>
  );
}

function spanBox(
  span: CalendarSpan,
  date: string,
  dayAt: (date: string) => Box | undefined,
): Box | undefined {
  if (span !== "week") return dayAt(date);
  const monday = firstDayOfWeek(date);
  const days = Array.from({ length: 7 }, (_, index) => dayAt(addDays(monday, index))).filter(
    (box) => box !== undefined,
  );
  if (days.length === 0) return undefined;
  const left = Math.min(...days.map((box) => box.x));
  const top = Math.min(...days.map((box) => box.y));
  const right = Math.max(...days.map((box) => box.x + box.width));
  const bottom = Math.max(...days.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function useTurningOver(moves: Moves | null): PageTurning | null {
  const { state } = useHousehold();
  const to = moves?.turning?.view ?? null;
  const moving = moves?.turning != null && moves.turning.stage !== "lying";
  const turn = moves?.turn;
  return useMemo(() => {
    if (!turn) return null;
    const page = to && calendarPage(to);
    const size = page && sizeOf(page, state.pages);
    const ruling = page && size ? calendarLayout(pageIdOf(page), size)?.ruling : undefined;
    return {
      turn,
      moving,
      byFinger: false,
      next: size ? { size, ruling } : undefined,
      canGoBack: false,
      canGoOn: false,
      swipes: false,
      catches: () => false,
      hold: () => {},
      follow: () => {},
      letGo: () => {},
    };
  }, [to, moving, turn, state.pages]);
}

type Grows = { x: Animated.Value; y: Animated.Value; scale: Animated.Value };

function grow(grows: Grows, { x, y, scale }: Moved) {
  grows.x.setValue(x);
  grows.y.setValue(y);
  grows.scale.setValue(scale);
}

function alongLook(moves: Moves, width: number): MovedLook {
  if (moves.dissolves) return { opacity: { at: [-1, 0, 1], is: [0, 1, 0] } };
  return { translateX: { at: [-1, 1], is: [-width, width] } };
}

function grownStyle(moves: Moves, grows?: Grows) {
  const { zoom } = moves;
  if (moves.dissolves) return { opacity: zoom };
  const opacity = zoom.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] });
  if (!grows) return { opacity };
  const left = Animated.subtract(1, zoom);
  return {
    opacity,
    transform: [
      { translateX: Animated.multiply(grows.x, left) },
      { translateY: Animated.multiply(grows.y, left) },
      { scale: Animated.add(1, Animated.multiply(Animated.subtract(grows.scale, 1), left)) },
    ],
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clipped,
  over: { ...StyleSheet.absoluteFill, pointerEvents: "none" },
});
