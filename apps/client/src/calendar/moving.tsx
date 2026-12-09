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

/** How long a new view waits, hidden, for its paper to say where it starts growing or shrinking
 *  from, before it shows anyway. */
const startWithinMilliseconds = 200;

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
 *  and calling `commit` to show the next view where the move says. */
export function useCalendarMoves(
  shown: CalendarView,
  commit: (next: CalendarView) => void,
  wide: boolean,
): { go: (next: CalendarView) => void; moves: Moves } {
  const [zooming, setZooming] = useState<Zoom | null>(null);
  const latest = useRef({ shown, commit, wide });
  latest.current = { shown, commit, wide };
  const [mover] = useState(() => new Mover(latest, setZooming));
  const moves = useMemo<Moves>(
    () => ({
      along: mover.along,
      zoom: mover.zoom,
      zooming,
      started: mover.started,
      paper: mover.paper,
      follow: mover.follow,
      release: mover.release,
    }),
    [mover, zooming],
  );
  return { go: mover.go, moves };
}

type Latest = { shown: CalendarView; commit: (next: CalendarView) => void; wide: boolean };

/** What `useCalendarMoves` keeps between draws: the animated values, where a move is, and the
 *  view's papers. */
class Mover {
  readonly along = new Animated.Value(0);
  readonly zoom = new Animated.Value(1);
  #phase: "rest" | "held" | "out" | "in" = "rest";
  #heldAt = 0;
  #target: CalendarView | null = null;
  #papers = new Set<PaperOnScreen>();
  #zooming: Zoom | null = null;
  #waiting: ReturnType<typeof setTimeout> | null = null;
  #goes = 0;
  readonly latest: { current: Latest };
  readonly setZooming: (zoom: Zoom | null) => void;

  constructor(latest: { current: Latest }, setZooming: (zoom: Zoom | null) => void) {
    this.latest = latest;
    this.setZooming = setZooming;
  }

  /** Moves to `next`, as `calendarMove` says. */
  go = (next: CalendarView) => {
    const { shown, wide } = this.latest.current;
    this.#goes += 1;
    const move = calendarMove(this.#target ?? shown, next, wide);
    if (move?.kind === "along") {
      this.#endZoom();
      this.#goAlong(next, move.way);
      return;
    }
    this.#endAlong();
    this.#endZoom();
    if (move === null) this.latest.current.commit(next);
    else this.#goZoom(next, move);
  };

  started = (zoom: Zoom) => {
    if (this.#zooming !== zoom) return;
    this.#stopWaiting();
    this.zoom.stopAnimation();
    Animated.timing(this.zoom, {
      toValue: 1,
      duration: moveMilliseconds,
      easing: moveEasing,
      useNativeDriver,
    }).start(({ finished }) => {
      if (finished && this.#zooming === zoom) this.#endZoom();
    });
  };

  paper = (paper: PaperOnScreen) => {
    this.#papers.add(paper);
    return () => {
      this.#papers.delete(paper);
    };
  };

  follow = (share: number) => {
    if (this.#phase === "out") return;
    this.along.stopAnimation();
    this.#phase = "held";
    this.#heldAt = share;
    this.along.setValue(share);
  };

  release = () => {
    if (this.#phase !== "held") return;
    this.#settle();
  };

  #goAlong(next: CalendarView, way: 1 | -1) {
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
      const { shown, wide, commit } = this.latest.current;
      const move = calendarMove(shown, target, wide);
      commit(target);
      this.along.setValue(move?.kind === "along" ? move.way : way);
      this.#settle();
    });
  }

  #settle() {
    this.#phase = "in";
    Animated.timing(this.along, {
      toValue: 0,
      duration: alongMilliseconds.in,
      easing: Easing.out(Easing.cubic),
      useNativeDriver,
    }).start(({ finished }) => {
      if (finished && this.#phase === "in") this.#phase = "rest";
    });
  }

  #goZoom(next: CalendarView, move: CalendarMove) {
    const paper = [...this.#papers].at(-1);
    if (!paper) {
      this.latest.current.commit(next);
      return;
    }
    const going = this.#goes;
    const show = (zoom: Zoom | null) => {
      if (going !== this.#goes) return;
      this.#goes += 1;
      this.#stopWaiting();
      if (zoom) {
        this.#zooming = zoom;
        this.zoom.stopAnimation();
        this.zoom.setValue(0);
        this.setZooming(zoom);
        this.#waiting = setTimeout(() => this.started(zoom), startWithinMilliseconds);
      }
      this.latest.current.commit(next);
    };
    this.#waiting = setTimeout(() => show(null), startWithinMilliseconds);
    paper.measure(next.date, (area, day) =>
      show(
        move.kind === "in"
          ? { kind: "in", from: day ?? area, date: next.date }
          : { kind: "out", area, date: next.date },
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
    this.along.stopAnimation();
    this.along.setValue(0);
    this.#phase = "rest";
    this.#target = null;
  }
}

/** Lets the views inside move as `moves` says. */
export function CalendarMoves({ moves, children }: { moves: Moves; children: ReactNode }) {
  return <MovesContext value={moves}>{children}</MovesContext>;
}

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
      setStart({ zoom: zooming, moved });
    });
  }, [zooming, start, waitsForFit, width]);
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
