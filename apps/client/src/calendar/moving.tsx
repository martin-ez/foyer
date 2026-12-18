import { type Box, calendarLayout, firstDayOfWeek, type PageSize } from "@foyer/shared";
import {
  createContext,
  memo,
  type ReactNode,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  type GestureResponderEvent,
  type GestureResponderHandlers,
  type HostInstance,
  PanResponder,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import { Canvas } from "react-native-skia";
import { afterNextPaint, moveAt, reducingMotion, useReduceMotion } from "../design/motion";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { PaperDrag } from "../design/paper-drag";
import { holdMoving } from "../design/stillness";
import { clipped } from "../design/styles";
import { colours, letGoPoints, paces, travelPace } from "../design/tokens";
import { addDays } from "../page/calendar-date";
import { DeskDrawing } from "../page/desk-drawing";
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
import type { Camera } from "../page/sheet-camera";
import { useHousehold } from "../shell/household";
import {
  type CalendarMove,
  calendarMove,
  carried,
  type Moved,
  onScreen,
  type Rect,
  unmoved,
} from "./calendar-moves";
import { type CalendarSpan, type CalendarView, calendarPage, stepCalendar } from "./calendar-view";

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
  /** Whether the papers dissolve in place rather than move, as with Reduce Motion on. */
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
  /** Starts the next move to another span from `rect`, where two fingers let go of the paper: the
   *  page they gathered, or the day they opened. */
  from: (rect: Rect) => void;
  /** The view the Calendar shows. */
  shown: CalendarView;
  /** How far the paper a finger swipes lies to the right, in its own widths, with the papers before
   *  and after it lying beside it: -1 once the next has come into its place, 1 the one before. */
  swiped: Animated.Value;
  /** The view of the paper a finger swipes along, until the paper it brought in lies in its place. */
  swiping: CalendarView | null;
  /** What a finger swiping the paper along does. */
  swipe: Swipe;
};

/** A paper swiped along: from `view`'s, to the one before or after it, which `onView` shows. */
export type SwipedFrom = { view: CalendarView; onView: (view: CalendarView) => void };

/** What a finger swiping the Calendar's paper along does. */
export type Swipe = {
  /** Whether the paper is moving on its own after a swipe, or the one it brought in is still being
   *  drawn, so a touch would stop it where it is. */
  catches: () => boolean;
  /** Takes hold of the paper `from` where it lies, `width` points wide on the screen, for a swipe
   *  that touched at `since` and has gone `dx` points by `time`, in milliseconds. */
  hold: (from: SwipedFrom, width: number, dx: number, time: number, since: number) => void;
  /** Moves the paper with the swipe, `dx` points sideways since the finger touched, at `time`. */
  follow: (dx: number, time: number) => void;
  /** Lets go of the paper at `time`, at the finger's speed: the paper beside it comes the rest of
   *  the way in, or it falls back. */
  letGo: (time: number) => void;
};

/** How the desk's printing of the view's day, such as its list, changes in place as the view moves
 *  along: `gone` fades it from 0 to 1, then the next day's prints top to bottom as `printed` goes
 *  from 0 to 1. */
export type DeskPrinting = { gone: Motion; printed: Motion };

/** How the Calendar goes to the next view: `moving` there as the move between them shows,
 *  `turningOver` the shown page to the next view's when it's along from it, or `inPlace`, showing it
 *  at once where the desk prints it again. */
export type GoesHow = "moving" | "turningOver" | "inPlace";

/** A page turning over to `view`'s: turning, then `turned` while that view's page is drawn under its
 *  rules, then `lying` open as the rules fade from over it. */
export type PageTurn = { view: CalendarView; stage: "turning" | "turned" | "lying" };

const MovesContext = createContext<Moves | null>(null);

const DeskPrintingContext = createContext<DeskPrinting | null>(null);

/** Moves the Calendar from the view `shown` to the next one as `go` is told, in every view that
 *  lays its papers in `Moving` and `MovingPaper` under `moves`, and prints its day in
 *  `PrintedInPlace` as `printing` says, then calls `show` where the move says, or as `go`'s `how`
 *  says otherwise. */
export function useCalendarMoves(
  shown: CalendarView,
  wide: boolean,
): {
  go: (next: CalendarView, show: () => void, how?: GoesHow) => void;
  moves: Moves;
  printing: DeskPrinting;
} {
  const [zooming, setZooming] = useState<Zoom | null>(null);
  const [turning, setTurning] = useState<PageTurn | null>(null);
  const [swiping, setSwiping] = useState<CalendarView | null>(null);
  const dissolves = useReduceMotion();
  const latest = useRef({ shown, wide });
  latest.current = { shown, wide };
  const [mover] = useState(() => new Mover(latest, { setZooming, setTurning, setSwiping }));
  const drawn = drawnKey(shown);
  useEffect(() => mover.drawn(drawn), [mover, drawn]);
  useEffect(() => () => mover.stop(), [mover]);
  const { span, date, page } = shown;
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
      from: mover.from,
      shown: { span, date, page },
      swiped: mover.swiped.value,
      swiping,
      swipe: mover.swipe,
    }),
    [mover, zooming, turning, dissolves, span, date, page, swiping],
  );
  const printing = useMemo(() => ({ gone: mover.gone, printed: mover.printed }), [mover]);
  return { go: mover.go, moves, printing };
}

type Latest = { shown: CalendarView; wide: boolean };

type Going = { view: CalendarView; show: () => void };

type Phase = "rest" | "out" | "landing" | "in" | "turned";

type Told = {
  setZooming: (zoom: Zoom | null) => void;
  setTurning: (turning: PageTurn | null) => void;
  setSwiping: (swiping: CalendarView | null) => void;
};

const swipeRests = [-1, 0, 1] as const;

class Mover {
  readonly along = new Motion(0);
  readonly zoom = new Animated.Value(1);
  readonly turn = new Animated.Value(0);
  readonly ruled = new Animated.Value(0);
  readonly gone = new Motion(0);
  readonly printed = new Motion(1);
  readonly swiped = new PaperDrag(0, {
    rests: () => swipeRests,
    letGoAt: letGoPoints.turn,
    onRest: (rest) => this.#swipeRested(rest),
  });
  #swipedFrom: SwipedFrom | null = null;
  #swiping: CalendarView | null = null;
  #swipedTo: CalendarView | null = null;
  #arrivedBySwipe = false;
  #fading = false;
  #unprinted = false;
  #turningTo: Going | null = null;
  #turnedTo: CalendarView | null = null;
  #phase: Phase = "rest";
  #moving: (() => void) | null = null;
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
  #from: Rect | null = null;
  readonly latest: { current: Latest };
  readonly told: Told;

  constructor(latest: { current: Latest }, told: Told) {
    this.latest = latest;
    this.told = told;
  }

  setZooming(zoom: Zoom | null) {
    this.told.setZooming(zoom);
  }

  setTurning(turning: PageTurn | null) {
    this.told.setTurning(turning);
  }

  readonly swipe: Swipe = {
    catches: () => this.swiped.moving || this.#landingSwiped(),
    hold: (from, width, dx, time, since) => {
      const catching = this.swipe.catches();
      if (this.#landingSwiped()) this.#lieOpen();
      const busy = this.#phase !== "rest" || this.#zooming !== null || this.#turningTo !== null;
      if (!catching && busy) return;
      this.#swipedFrom = from;
      this.#setSwiping(from.view);
      if (catching) this.#printAgain();
      this.swiped.hold(width, dx, time, since);
    },
    follow: (dx, time) => this.swiped.follow(dx, time),
    letGo: (time) => {
      if (!this.swiped.held) return;
      if (this.swiped.letGo(time) !== 0) this.#fadePrinting();
    },
  };

  /** Stops what moves on its own. */
  stop() {
    this.#stopLanding();
    this.#stopWaiting();
    this.swiped.restAt(0);
    this.gone.stop();
    this.printed.stop();
  }

  #swipeRested(rest: number) {
    const from = this.#swipedFrom;
    this.#swipedFrom = null;
    if (rest === 0 || !from) {
      this.#endSwipe();
      return;
    }
    const next = stepCalendar(from.view, rest < 0 ? 1 : -1);
    this.#swipedTo = next;
    from.onView(next);
    if (this.#swipedTo !== next) return;
    this.#swipedTo = null;
    this.#endSwipe();
    this.#printAgain();
  }

  /** Whether the paper a swipe brought in is still being drawn under its rules. */
  #landingSwiped() {
    return this.#arrivedBySwipe && this.#phase === "turned";
  }

  #setSwiping(view: CalendarView | null) {
    if (this.#swiping === view) return;
    this.#swiping = view;
    this.told.setSwiping(view);
  }

  #endSwipe() {
    this.#swipedFrom = null;
    this.#arrivedBySwipe = false;
    this.swiped.restAt(0);
    this.#setSwiping(null);
  }

  #fadePrinting(then?: () => void) {
    this.#fading = true;
    this.gone.to(1, paces.fade, () => then?.());
  }

  #printAgain() {
    this.#fading = false;
    this.gone.to(0, paces.print);
  }

  /** Covers the desk's printing, which shows again under the cover, so the next day's is drawn
   *  before it prints. */
  #unprint() {
    this.#fading = false;
    this.#unprinted = true;
    this.printed.set(0);
    this.gone.set(0);
  }

  /** Prints the day the Calendar arrived on, once its paper starts to lie in its place. */
  #printArrived() {
    if (!this.#unprinted) return;
    this.#unprinted = false;
    this.printed.to(1, reducingMotion() ? paces.dissolve : paces.print);
  }

  #movedTo(phase: Phase) {
    this.#phase = phase;
    if (phase !== "rest") this.#moving ??= holdMoving();
    else {
      this.#moving?.();
      this.#moving = null;
    }
  }

  go = (next: CalendarView, show: () => void, how: GoesHow = "moving") => {
    const swipedTo = this.#swipedTo;
    this.#swipedTo = null;
    if (swipedTo && how === "moving" && drawnKey(swipedTo) === drawnKey(next)) {
      this.#endTurn();
      this.#endAlong();
      this.#endZoom();
      this.#goes += 1;
      this.#arriveSwiped({ view: next, show });
      return;
    }
    this.#endSwipe();
    this.#endTurn();
    const { shown, wide } = this.latest.current;
    const from = this.#from;
    this.#from = null;
    this.#goes += 1;
    if (how === "inPlace") {
      this.#endAlong();
      this.#endZoom();
      show();
      return;
    }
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
      if (how === "turningOver" && this.#papers.size > 0) {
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

  #goAlong(next: Going, way: 1 | -1) {
    this.#heading = next.view;
    if (this.#phase === "landing") {
      this.#arrive(next, way);
      return;
    }
    this.#target = next;
    if (this.#phase === "out") return;
    this.#movedTo("out");
    let left = 2;
    const out = () => {
      left -= 1;
      const target = this.#target;
      if (left > 0 || this.#phase !== "out" || !target) return;
      this.#target = null;
      this.#arrive(target, way);
    };
    this.#fadePrinting(out);
    this.along.to(-way, paces.alongOut, ({ finished }) => {
      if (finished) out();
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
    this.#unprint();
    next.show();
    this.#stopLanding();
    this.#landing = setTimeout(() => this.#land(), landWithinMilliseconds);
  }

  /** Shows `next`, whose paper a swipe brought in beside the shown one, under its rules while it's
   *  drawn out of sight where the shown one lay, then lays it in their place as they fade. */
  #arriveSwiped(next: Going) {
    this.#arrivedBySwipe = true;
    this.turn.stopAnimation();
    this.turn.setValue(1);
    this.ruled.stopAnimation();
    this.ruled.setValue(1);
    this.#turnedTo = next.view;
    this.#movedTo("turned");
    this.#arrived = drawnKey(next.view);
    this.#drawnYet = false;
    this.#unlaid = new Set(this.#papers);
    this.#unprint();
    next.show();
    this.setTurning({ view: next.view, stage: "turned" });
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
    this.#printArrived();
    this.#movedTo("in");
    this.along.to(0, paces.alongIn, ({ finished }) => {
      if (!finished || this.#phase !== "in") return;
      this.#movedTo("rest");
      this.#heading = null;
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
    this.#printArrived();
    this.#stopLanding();
    this.#unlaid.clear();
    this.#movedTo("rest");
    if (this.#arrivedBySwipe) this.#endSwipe();
    if (!view) return;
    this.setTurning({ view, stage: "lying" });
    moveAt(this.ruled, 0, paces.fade, useNativeDriver).start(({ finished }) => {
      if (!finished || this.#turnedTo !== view) return;
      this.#turnedTo = null;
      this.setTurning(null);
    });
  }

  #endTurn() {
    this.#printArrived();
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
    if (this.#arrivedBySwipe) this.#endSwipe();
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
    if (this.#fading) this.#printAgain();
    this.#printArrived();
    this.#stopLanding();
    this.#unlaid.clear();
    this.along.set(0);
    this.#movedTo("rest");
    this.#target = null;
    this.#heading = null;
  }
}

function drawnKey(view: CalendarView): string {
  return `${view.span} ${view.date} ${view.page ?? false}`;
}

/** Lets the views inside move as `moves` says, and print their day in place as `printing` says. */
export function CalendarMoves({
  moves,
  printing,
  children,
}: {
  moves: Moves;
  printing: DeskPrinting;
  children: ReactNode;
}) {
  return (
    <MovesContext value={moves}>
      <DeskPrintingContext value={printing}>{children}</DeskPrintingContext>
    </MovesContext>
  );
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

const fadesAway: MovedLook = { opacity: { at: [0, 1], is: [1, 0] } };
const unprints: MovedLook = { scaleY: { at: [0, 1], is: [1, 0] } };
const dissolvesIn: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };
const unseen: MovedLook = { opacity: { at: [0, 1], is: [0, 0] } };
const still: MovedLook = {};

/** What the desk prints of the Calendar's day, such as its list: as the view moves along, it fades,
 *  then prints the next day's in place, top to bottom, since the desk never moves. */
export function PrintedInPlace({ children }: { children: ReactNode }) {
  const printing = use(DeskPrintingContext);
  const dissolves = useReduceMotion();
  if (!printing) return <View style={styles.fill}>{children}</View>;
  const { gone, printed } = printing;
  return (
    <View style={styles.fill}>
      <MovedView motion={gone} look={fadesAway} style={styles.fill}>
        <MovedView motion={printed} look={dissolves ? dissolvesIn : still} style={styles.fill}>
          {children}
        </MovedView>
      </MovedView>
      <MovedView motion={printed} look={dissolves ? unseen : unprints} style={styles.unprinted}>
        {null}
      </MovedView>
    </View>
  );
}

/** The Calendar's page of `view`, `children`, on a page of `size` whose days lie where `dayAt` says.
 *  It slides off and on as the view moves along, and coming from another span it grows out of its
 *  day's box there, or shrinks its day into where that page lay. A finger swipes it along, with the
 *  pages before and after it lying beside it, to show the one it brings in with `onView`. */
export function MovingPaper({
  view,
  onView,
  size,
  dayAt,
  children,
}: {
  view: CalendarView;
  onView: (view: CalendarView) => void;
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
  const [{ width, height }, setBox] = useState({ width: 0, height: 0 });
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

  const swiping = useCalendarSwipes(moves, view, onView, width);
  const turning = swiping.turning ?? outerTurning;
  const ruledOver = useMemo(() => turning && { ...turning, moving: true }, [turning]);
  const turn = moves?.turning ?? null;
  const besides = useBesides(moves, view);
  const swiped = moves?.swiped;
  const swipedStyle = useMemo(
    () =>
      swiped && width > 0
        ? {
            transform: [
              {
                translateX: swiped.interpolate({
                  inputRange: [-1, 1],
                  outputRange: [-width, width],
                }),
              },
            ],
          }
        : null,
    [swiped, width],
  );
  const scale = fitted && size.width > 0 ? fitted.width / size.width : 0;
  const { left: pageLeft = 0, top: pageTop = 0, deskHeight = 0 } = fitted ?? {};
  const papersBeside = useMemo(
    () =>
      besides && scale > 0
        ? ([-1, 1] as const).map((way) => (
            <PaperBeside
              key={way}
              view={stepCalendar(besides, way)}
              left={way * width}
              top={height - deskHeight}
              width={width}
              height={deskHeight}
              camera={{ x: pageLeft, y: pageTop, scale }}
              catching={swiping.catching}
            />
          ))
        : null,
    [besides, scale, width, height, deskHeight, pageLeft, pageTop, swiping.catching],
  );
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
      onLayout={({ nativeEvent }) =>
        setBox({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
      }
    >
      <MovedView motion={moves.along} look={alongLook(moves, width)} style={styles.fill}>
        <Animated.View style={[styles.fill, swipedStyle]}>
          {papersBeside}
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
        </Animated.View>
      </MovedView>
    </View>
  );
}

/** The blank page of `view`, as it's printed before anything is put on it, lying where `camera`
 *  says on a desk `width` by `height` points, `left` and `top` from the shown one's, the way a swipe
 *  brings it in, taking a touch with `catching`'s handlers. */
const PaperBeside = memo(function PaperBeside({
  view,
  left,
  top,
  width,
  height,
  camera,
  catching,
}: {
  view: CalendarView;
  left: number;
  top: number;
  width: number;
  height: number;
  camera: Camera;
  catching: GestureResponderHandlers | undefined;
}) {
  const { state } = useHousehold();
  const page = calendarPage(view);
  const pageId = pageIdOf(page);
  const { width: pageWidth, height: pageHeight } = sizeOf(page, state.pages);
  const size = useMemo(() => ({ width: pageWidth, height: pageHeight }), [pageWidth, pageHeight]);
  const ruling = useMemo(() => calendarLayout(pageId, size)?.ruling, [pageId, size]);
  const drawing = useMemo(
    () => <DeskDrawing page={size} ruling={ruling} camera={camera} bare />,
    [size, ruling, camera],
  );
  return (
    <View aria-hidden {...catching} style={[styles.beside, { left, top, width, height }]}>
      <Canvas style={styles.fill}>{drawing}</Canvas>
    </View>
  );
});

/** The view whose pages before and after it lie beside its paper, `view`'s, while a finger swipes
 *  it along, until the paper it brought in lies in its place. */
function useBesides(moves: Moves | null, view: CalendarView): CalendarView | null {
  const swiping = moves?.swiping ?? null;
  return swiping && samePaper(swiping, view) ? swiping : null;
}

function samePaper(one: CalendarView, other: CalendarView): boolean {
  return one.span === other.span && (one.page ?? false) === (other.page ?? false);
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

type CalendarSwipes = {
  turning: PageTurning | null;
  catching: GestureResponderHandlers | undefined;
};

/** How the Calendar's paper of `view` turns over to the next day as Foyer opens on a new day, and
 *  how a swipe moves it along to the one before or after, which `onView` shows: with the finger, as
 *  far as it goes, the paper's box `width` points wide sliding as a whole. `catching` takes a touch
 *  on the papers beside it, which show only as it moves, as one on the paper: it stops them where
 *  they are, or swipes along once they lie still. */
function useCalendarSwipes(
  moves: Moves | null,
  view: CalendarView,
  onView: (view: CalendarView) => void,
  width: number,
): CalendarSwipes {
  const { state } = useHousehold();
  const to = moves?.turning?.view ?? null;
  const moving = moves?.turning != null && moves.turning.stage !== "lying";
  const turn = moves?.turn;
  const swipe = moves?.swipe;
  const latest = useRef({ view, onView, width });
  latest.current = { view, onView, width };
  const turning = useMemo<PageTurning | null>(() => {
    if (!turn || !swipe) return null;
    const page = to && calendarPage(to);
    const size = page && sizeOf(page, state.pages);
    const ruling = page && size ? calendarLayout(pageIdOf(page), size)?.ruling : undefined;
    return {
      turn,
      moving,
      byFinger: false,
      next: size ? { size, ruling } : undefined,
      canGoBack: true,
      canGoOn: true,
      swipes: true,
      catches: swipe.catches,
      hold: (_pageWidth, dx, time, since) =>
        swipe.hold(latest.current, latest.current.width, dx, time, since),
      follow: swipe.follow,
      letGo: swipe.letGo,
    };
  }, [to, moving, turn, swipe, state.pages]);
  const catching = useMemo(() => {
    if (!swipe) return undefined;
    const letGo = ({ nativeEvent }: GestureResponderEvent) => swipe.letGo(nativeEvent.timestamp);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: ({ nativeEvent: { timestamp } }) =>
        swipe.hold(latest.current, latest.current.width, 0, timestamp, timestamp),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: ({ nativeEvent }, { dx }) => swipe.follow(dx, nativeEvent.timestamp),
      onPanResponderRelease: letGo,
      onPanResponderTerminate: letGo,
    }).panHandlers;
  }, [swipe]);
  return { turning, catching };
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
  beside: { position: "absolute" },
  unprinted: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colours.surface,
    transformOrigin: "50% 100%",
    pointerEvents: "none",
  },
});
