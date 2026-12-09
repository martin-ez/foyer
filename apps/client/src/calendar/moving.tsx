import type { Box, PageSize } from "@foyer/shared";
import { createContext, type ReactNode, use, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, type HostInstance, Platform, StyleSheet, View } from "react-native";
import {
  type FittedPage,
  PageFitContext,
  type PageFitting,
  usePageFitting,
} from "../page/page-fit";
import { moveEasing, moveMilliseconds } from "../shell/cards-move";
import {
  alongMilliseconds,
  type CalendarMove,
  calendarMove,
  carried,
  type Moved,
  onScreen,
  outMilliseconds,
  type Rect,
  unmoved,
} from "./calendar-moves";
import type { CalendarView } from "./calendar-view";

const useNativeDriver = Platform.OS !== "web";

/** How long a move to another span waits for the shown paper to say where it lies, before the
 *  next view shows without growing or shrinking. */
const measureWithinMilliseconds = 200;

/** How long a new view waits, hidden, for its paper to say where it starts growing or shrinking
 *  from, before it shows anyway, while it's drawn and laid out. */
const startWithinMilliseconds = 600;

/** How long the next paper waits off the side it lies on, at most, for the view to be drawn. */
const landWithinMilliseconds = 500;

/** A move to a shorter or a longer span under way: what the old view's paper said, and the day the
 *  new view shows. */
type Zoom = { kind: "in"; from: Rect; date: string } | { kind: "out"; area: Rect; date: string };

/** The paper a view shows, such as a week's page, which says where it lies in the window and where
 *  one of its days lies on it, if it's on it. */
type PaperOnScreen = {
  measure: (date: string, then: (paper: Rect, day: Rect | null) => void) => void;
};

type Moves = {
  /** How far the view's papers lie to the right, in their own widths: the next slides in from 1 to
   *  0, and the shown one out from 0 to -1, or the other way for an earlier one. */
  along: Animated.Value;
  /** How far the new view has grown or shrunk into place, from 0 to 1, at rest. */
  zoom: Animated.Value;
  zooming: Zoom | null;
  ahead: (view: CalendarView) => CalendarView;
  /** Whether the new view's paper may still say where it starts, before the zoom starts without
   *  it. Once it has said so, it calls `started`. */
  claim: (zoom: Zoom) => boolean;
  /** Hears that the new view's paper lies where it starts, so that the zoom can start. */
  started: (zoom: Zoom) => void;
  /** Adds the view's paper, and gives what takes it away. */
  paper: (paper: PaperOnScreen) => () => void;
  /** Holds the papers a finger has moved `share` of their widths sideways, to the right when it's
   *  more than 0. Showing another view lets them go on from there. */
  follow: (share: number) => void;
  /** Lets go of the papers a finger held, back into place. */
  release: () => void;
};

const MovesContext = createContext<Moves | null>(null);

/** Moves the Calendar from the view `shown` to the next one, as `go` is told, animating the move
 *  in every view that lays its papers in `Moving` and `MovingPaper` under the provider of `moves`,
 *  and calling the `show` it's given to show the next view where the move says. */
export function useCalendarMoves(
  shown: CalendarView,
  wide: boolean,
): { go: (next: CalendarView, show: () => void) => void; moves: Moves } {
  const [zooming, setZooming] = useState<Zoom | null>(null);
  const latest = useRef({ shown, wide });
  latest.current = { shown, wide };
  const [mover] = useState(() => new Mover(latest, setZooming));
  const drawn = drawnKey(shown);
  useEffect(() => mover.drawn(drawn), [mover, drawn]);
  const moves = useMemo<Moves>(
    () => ({
      along: mover.along,
      zoom: mover.zoom,
      zooming,
      ahead: mover.ahead,
      claim: mover.claim,
      started: mover.started,
      paper: mover.paper,
      follow: mover.follow,
      release: mover.release,
    }),
    [mover, zooming],
  );
  return { go: mover.go, moves };
}

type Latest = { shown: CalendarView; wide: boolean };

/** A view the Calendar goes to, and what shows it. */
type Going = { view: CalendarView; show: () => void };

/** What `useCalendarMoves` keeps between draws: the animated values, where a move is, and the
 *  view's papers. */
class Mover {
  readonly along = new Animated.Value(0);
  readonly zoom = new Animated.Value(1);
  #phase: "rest" | "held" | "out" | "landing" | "in" = "rest";
  #heldAt = 0;
  #target: Going | null = null;
  #heading: CalendarView | null = null;
  #papers = new Set<PaperOnScreen>();
  #zooming: Zoom | null = null;
  #zoomStarted = false;
  #waiting: ReturnType<typeof setTimeout> | null = null;
  #landing: ReturnType<typeof setTimeout> | null = null;
  #arrived = "";
  #goes = 0;
  readonly latest: { current: Latest };
  readonly setZooming: (zoom: Zoom | null) => void;

  constructor(latest: { current: Latest }, setZooming: (zoom: Zoom | null) => void) {
    this.latest = latest;
    this.setZooming = setZooming;
  }

  /** Moves to `next`, as `calendarMove` says, calling `show` to show it. */
  go = (next: CalendarView, show: () => void) => {
    const { shown, wide } = this.latest.current;
    this.#goes += 1;
    const move = calendarMove(this.#heading ?? shown, next, wide);
    if (move?.kind === "along") {
      this.#endZoom();
      this.#goAlong({ view: next, show }, move.way);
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

  claim = (zoom: Zoom) => {
    if (this.#zooming !== zoom || this.#zoomStarted) return false;
    this.#stopWaiting();
    this.#waiting = setTimeout(() => this.started(zoom), startWithinMilliseconds);
    return true;
  };

  started = (zoom: Zoom) => {
    if (this.#zooming !== zoom || this.#zoomStarted) return;
    this.#zoomStarted = true;
    this.#stopWaiting();
    this.zoom.stopAnimation();
    requestAnimationFrame(() => {
      if (this.#zooming !== zoom) return;
      Animated.timing(this.zoom, {
        toValue: 1,
        duration: moveMilliseconds,
        easing: moveEasing,
        useNativeDriver,
      }).start(({ finished }) => {
        if (finished && this.#zooming === zoom) this.#endZoom();
      });
    });
  };

  /** Hears that the view shown has been drawn, so that the next paper, waiting off its side,
   *  slides in without missing its first frames while the view is drawn. */
  drawn = (view: string) => {
    if (this.#phase === "landing" && view === this.#arrived) {
      requestAnimationFrame(() => this.#land());
    }
  };

  paper = (paper: PaperOnScreen) => {
    this.#papers.add(paper);
    return () => {
      this.#papers.delete(paper);
    };
  };

  follow = (share: number) => {
    if (this.#phase === "out" || this.#phase === "landing") return;
    this.along.stopAnimation();
    this.#phase = "held";
    this.#heldAt = share;
    this.along.setValue(share);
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
    const from = this.#phase === "held" ? this.#heldAt : 0;
    this.#phase = "out";
    this.along.stopAnimation();
    Animated.timing(this.along, {
      toValue: -way,
      duration: outMilliseconds(-way * from),
      easing: Easing.in(Easing.cubic),
      useNativeDriver,
    }).start(({ finished }) => {
      const target = this.#target;
      if (!finished || this.#phase !== "out" || !target) return;
      this.#target = null;
      this.#arrive(target, way);
    });
  }

  /** Shows `next` off the side it lies on, until it's drawn. */
  #arrive(next: Going, way: 1 | -1) {
    const { shown, wide } = this.latest.current;
    const move = calendarMove(shown, next.view, wide);
    this.#phase = "landing";
    this.#arrived = drawnKey(next.view);
    this.along.setValue(move?.kind === "along" ? move.way : way);
    next.show();
    this.#stopLanding();
    this.#landing = setTimeout(() => this.#land(), landWithinMilliseconds);
  }

  #land() {
    if (this.#phase !== "landing") return;
    this.#stopLanding();
    this.#settle();
  }

  #stopLanding() {
    if (this.#landing) clearTimeout(this.#landing);
    this.#landing = null;
  }

  #settle() {
    this.#phase = "in";
    Animated.timing(this.along, {
      toValue: 0,
      duration: alongMilliseconds.in,
      easing: Easing.out(Easing.cubic),
      useNativeDriver,
    }).start(({ finished }) => {
      if (!finished || this.#phase !== "in") return;
      this.#phase = "rest";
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
      if (zoom) {
        this.#zooming = zoom;
        this.#zoomStarted = false;
        this.zoom.stopAnimation();
        this.zoom.setValue(0);
        this.setZooming(zoom);
        this.#waiting = setTimeout(() => this.started(zoom), startWithinMilliseconds);
      }
      next.show();
    };
    const { date } = next.view;
    this.#waiting = setTimeout(() => show(null), measureWithinMilliseconds);
    paper.measure(date, (area, day) =>
      show(
        move.kind === "in" ? { kind: "in", from: day ?? area, date } : { kind: "out", area, date },
      ),
    );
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
    this.along.stopAnimation();
    this.along.setValue(0);
    this.#phase = "rest";
    this.#target = null;
    this.#heading = null;
  }
}

/** What says which view is drawn, to hear when the one a move arrives at has been. */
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
      <Animated.View style={[styles.fill, movedStyle(moves, width, unmoved)]}>
        {children}
      </Animated.View>
    </View>
  );
}

/** The page of the Calendar's view, `children`, inside the layout's `PageFitContext`, on a page of
 *  `size` whose days lie where `dayAt` says, if it has any. It slides off and on as the view moves
 *  along. Moving to a shorter span, the next view grows out of the day's box on it, and to a
 *  longer one, its day shrinks into where this page lay. */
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
  const box = useRef<HostInstance>(null);
  const [width, setWidth] = useState(0);
  const [fitted, setFitted] = useState<FittedPage | null>(null);
  const [start, setStart] = useState<{ zoom: Zoom; moved: Moved } | null>(null);
  const latest = useRef({ size, dayAt, fitted });
  latest.current = { size, dayAt, fitted };
  const fitting = useMemo<PageFitting>(
    () => ({
      ...outer,
      onFitted: (page) => {
        setFitted(page);
        outer.onFitted?.(page);
      },
    }),
    [outer],
  );

  const register = moves?.paper;
  useEffect(() => {
    if (!register) return;
    const dayOn = (paper: Rect, date: string) => {
      const { size, dayAt, fitted } = latest.current;
      const day = dayAt?.(date);
      return day && fitted ? onScreen(paper, fitted, size, day) : null;
    };
    return register({
      measure: (date, then) =>
        box.current?.measureInWindow((x, y, width, height) => {
          const paper = { x, y, width, height };
          then(paper, dayOn(paper, date));
        }),
    });
  }, [register]);

  const zooming = moves?.zooming ?? null;
  const claim = moves?.claim;
  const started = moves?.started;
  const waitsForFit = zooming?.kind === "out" && fitted === null;
  useEffect(() => {
    if (!zooming || start?.zoom === zooming || waitsForFit || width === 0) return;
    box.current?.measureInWindow((x, y, width, height) => {
      const rest = { x, y, width, height };
      const { size, dayAt, fitted } = latest.current;
      const day = zooming.kind === "out" ? dayAt?.(zooming.date) : undefined;
      const moved =
        zooming.kind === "in"
          ? carried(rest, rest, zooming.from)
          : day && fitted
            ? carried(rest, onScreen(rest, fitted, size, day), zooming.area)
            : unmoved;
      if (claim?.(zooming)) setStart({ zoom: zooming, moved });
    });
  }, [zooming, start, waitsForFit, width, claim]);
  useEffect(() => {
    if (start && start.zoom === zooming) started?.(start.zoom);
  }, [start, zooming, started]);

  const content = <PageFitContext value={fitting}>{children}</PageFitContext>;
  if (!moves) return <View style={styles.fill}>{content}</View>;
  const grows = zooming !== null && start?.zoom === zooming ? start.moved : unmoved;
  return (
    <View
      ref={box}
      style={[styles.fill, zooming ? null : styles.clipped]}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
    >
      <Animated.View style={[styles.fill, movedStyle(moves, width, grows)]}>
        {content}
      </Animated.View>
    </View>
  );
}

function movedStyle(moves: Moves, width: number, grows: Moved) {
  const { along, zoom } = moves;
  return {
    opacity: zoom.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
    transform: [
      { translateX: along.interpolate({ inputRange: [-1, 1], outputRange: [-width, width] }) },
      { translateX: zoom.interpolate({ inputRange: [0, 1], outputRange: [grows.x, 0] }) },
      { translateY: zoom.interpolate({ inputRange: [0, 1], outputRange: [grows.y, 0] }) },
      { scale: zoom.interpolate({ inputRange: [0, 1], outputRange: [grows.scale, 1] }) },
    ],
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clipped: { overflow: "hidden" },
});
