import type { Space } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { router } from "expo-router";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Animated, type LayoutChangeEvent, type ViewStyle } from "react-native";
import type { Place } from "../cards/card-contents";
import { placeName, samePlace } from "../cards/card-order";
import { afterNextPaint, moveAt, reducingMotion } from "../design/motion";
import { PaperDrag } from "../design/paper-drag";
import { letGoPoints, paces, placeSwipe, travelPace } from "../design/tokens";
import type { Finger } from "../design/touches";
import { useViewPlace } from "./in-front";
import { placeBeside, swipeRests, type Way, wayAfterSwipe, wayOf } from "./next-place";
import { travelReach } from "./paper-travel";
import { placeHref } from "./places";

/** The title the view of a place shows, `title`, and where its row prints it, `at`, from the row's
 *  top left corner, if that view has opened. */
export type PlaceTitle = { title: string; at: { x: number; y: number } | null };

/** The titles the views' title rows say, by place. Saying one never renders the frame, so the
 *  Calendar turning its day renders only the day. */
export type SaidTitles = {
  now: () => ReadonlyMap<string, PlaceTitle>;
  subscribe: (listener: () => void) => () => void;
};

/** What a view's title row tells the frame of a finger swiping along it to the place beside. */
export type SwipeHandle = {
  /** Takes hold of the printing under a finger that touched at `finger` and has moved along a
   *  row `width` wide, at `time`. Gives whether it took hold: not while all the cards move, nor
   *  while a place is opening. */
  hold: (finger: Finger, time: number, width: number) => boolean;
  /** Follows the finger along the row at `time`. */
  follow: (finger: Finger, time: number) => void;
  /** Lets go at `time`: past a third of the row, or flicked, the place beside opens, and otherwise
   *  the printing comes back. */
  letGo: (time: number) => void;
  /** Opens the place beside, the way `way` goes, without a finger, as a screen reader asks. */
  go: (way: Way) => void;
};

/** How a swipe along the title row of the view of `from` stands: `held` under a finger, coming
 *  `back` once let go early, or `going` to `to`, its name printed in the title's place once the
 *  finger `crossed` the let-go point. */
export type Swipe =
  | { at: "still" }
  | {
      at: "held" | "back";
      from: Place;
      width: number;
      names: Readonly<Record<Way, PlaceTitle | null>>;
      way: Way | null;
      crossed: boolean;
    }
  | {
      at: "going";
      from: Place;
      width: number;
      names: Readonly<Record<Way, PlaceTitle | null>>;
      way: Way;
      to: Place;
      crossed: boolean;
      paper: boolean;
    };

/** A place opened by a swipe along the title row, whose view prints as it arrives: the swipe went
 *  `way`, printed `name` in the title's place, if it got that far, and lays the place's paper over
 *  a phone's list `withPaper`, as one lay over the list it left. */
export type Arrival = {
  key: number;
  to: Place;
  way: Way;
  name: string | null;
  withPaper: boolean;
  /** Or the place in front laid out again for a window changed between wide and a phone's width:
   *  as it was laid out before, `wasWide`, its paper travelling from `from` points across. */
  relaid: { wasWide: boolean; from: number } | null;
};

/** What the frame shares with the views of a swipe along a title row. */
export type PlaceSwipeFrame = {
  handle: SwipeHandle;
  swipe: Swipe;
  inFront: Place;
  /** The titles the views' title rows say, which `usePlacesBeside` follows. */
  titles: SaidTitles;
  /** The places, in the order a swipe goes through them. */
  places: readonly Place[];
  /** The household's spaces, which name the places no view has said a title for. */
  spaces: readonly Space[];
  arrival: Arrival | null;
  /** Says the title the title row `by` shows for the view of `place`, or that it no longer does. */
  sayTitle: (place: Place, by: number, title: PlaceTitle | null) => void;
  /** How far the finger has moved along the title row, as a share of its width. */
  along: Animated.Value;
  /** How far the old printing has gone, from 0 to 1, once the finger crossed the let-go point. */
  gone: Animated.Value;
  /** How far the next place's name has printed in the title's place, from 0 to 1. */
  named: Animated.Value;
  /** How the desk's printing lies while a finger swipes it: drifted and faded. */
  printing: Animated.WithAnimatedValue<ViewStyle> | null;
  paper: {
    /** How far the paper lying on the desk has travelled sideways, as a share of the way off it,
     *  from -1, off its left edge, to 1, off its right. */
    away: Animated.Value;
    /** How wide the desk is, in points. */
    deskWidth: number;
    /** How much of the paper shows, as it dissolves in place with Reduce Motion on. */
    shown: Animated.Value;
    /** Says that paper `id` lies on the desk of the view in front, `at` points across it once
     *  laid out, or, with `lies` false, that it no longer does. */
    say: (id: number, lies: boolean, at?: number) => void;
    /** Whether paper travels now, so it lies above the desk's printing on its way. */
    travelling: boolean;
    /** Where the paper lay across the desk before the window's layout changed, which the paper
     *  that lies there now travels from, or null while it doesn't. */
    from: number | null;
  };
};

const PlaceSwipeContext = createContext<PlaceSwipeFrame | null>(null);

/** Shares the frame's swipe along the title rows with the views inside it. */
export const PlaceSwipeProvider = PlaceSwipeContext.Provider;

/** The swipe along the title row of the view in front, `inFront`, among `places`: while the cards
 *  are still, `idle`, a finger moves the desk's printing toward the place beside, which opens past
 *  a third of the row, as the paper on a desk `size` wide travels off and the new place's in. */
export function usePlaceSwipe({
  inFront,
  places,
  spaces,
  idle,
  size,
  wide,
}: {
  inFront: Place;
  places: readonly Place[];
  spaces: readonly Space[];
  idle: boolean;
  size: { width: number; height: number };
  /** Whether the window is wide: as that changes, the view in front prints again in place as it
   *  arrives, and its paper travels from where it lay to where it lies now. */
  wide: boolean;
}): PlaceSwipeFrame {
  const [swipe, setSwipeNow] = useState<Swipe>({ at: "still" });
  const [arrival, setArrival] = useState<Arrival | null>(null);
  const [{ titles, sayAt }] = useState(saidTitles);
  const [gone] = useState(() => new Animated.Value(0));
  const [named] = useState(() => new Animated.Value(0));
  const [away] = useState(() => new Animated.Value(0));
  const [shown] = useState(() => new Animated.Value(1));
  const papers = useRef(new Map<number, number | null>());
  const arrivals = useRef(0);
  const latestSwipe = useRef(swipe);
  const setSwipe = useCallback((next: Swipe) => {
    latestSwipe.current = next;
    setSwipeNow(next);
  }, []);
  const rests = useRef<readonly number[]>([0]);
  const [drag] = useState(
    () =>
      new PaperDrag(0, {
        rests: () => rests.current,
        letGoAt: letGoPoints.along,
        ends: "slow",
        felt: true,
        onRest: (rest) => {
          if (rest === 0 && latestSwipe.current.at === "back") setSwipe({ at: "still" });
        },
      }),
  );
  const latest = useRef({ inFront, places, spaces, titles, idle, size, wide });
  latest.current = { inFront, places, spaces, titles, idle, size, wide };

  const [laidWide, setLaidWide] = useState(wide);
  if (laidWide !== wide) {
    setLaidWide(wide);
    if (idle && swipe.at === "still") {
      arrivals.current += 1;
      const [from = 0] = [...papers.current.values()].filter((at): at is number => at !== null);
      setArrival({
        key: arrivals.current,
        to: inFront,
        way: 1,
        name: null,
        withPaper: false,
        relaid: { wasWide: laidWide, from },
      });
    }
  }
  const relaidKey = arrival?.relaid ? arrival.key : null;
  useLayoutEffect(() => {
    if (relaidKey === null) return;
    const reduce = reducingMotion();
    if (reduce) shown.setValue(0);
    else away.setValue(1);
    let live = true;
    afterNextPaint(() => {
      if (!live) return;
      const arriving = reduce
        ? moveAt(shown, 1, travelPace("in", true), false)
        : moveAt(away, 0, travelPace("in", false), false);
      let waiting = 2;
      const arrived = () => {
        waiting -= 1;
        if (waiting === 0) setArrival((now) => (now?.key === relaidKey ? null : now));
      };
      arriving.start(arrived);
      setTimeout(arrived, Math.max(paces.settle.duration, paces.print.duration));
    });
    return () => {
      live = false;
    };
  }, [relaidKey, away, shown]);

  const handle = useMemo((): SwipeHandle => {
    const besideOf = (place: Place) => {
      const { places, spaces, titles } = latest.current;
      return titlesBeside(places, place, (beside) => titleOf(beside, titles.now(), spaces));
    };

    const cross = (crossed: boolean) => {
      const reduce = reducingMotion();
      moveAt(gone, crossed ? 1 : 0, crossed ? paces.fade : paces.print, false).start();
      moveAt(
        named,
        crossed ? 1 : 0,
        crossed ? (reduce ? paces.dissolve : paces.print) : paces.fade,
        false,
      ).start();
    };

    const arrive = (going: Extract<Swipe, { at: "going" }>) => {
      const { wide } = latest.current;
      arrivals.current += 1;
      const reduce = reducingMotion();
      if (reduce) shown.setValue(0);
      else away.setValue(sidesOf(going.way, wide).comes);
      setArrival({
        key: arrivals.current,
        to: going.to,
        way: going.way,
        name: going.crossed ? (going.names[going.way]?.title ?? null) : null,
        withPaper: going.paper && !wide,
        relaid: null,
      });
      setSwipe({ at: "still" });
      router.navigate(placeHref(going.to));
      afterNextPaint(() => {
        drag.restAt(0);
        gone.setValue(0);
        named.setValue(0);
        const arriving = reduce
          ? moveAt(shown, 1, travelPace("in", true), false)
          : moveAt(away, 0, travelPace("in", false), false);
        const key = arrivals.current;
        let waiting = 2;
        const arrived = () => {
          waiting -= 1;
          if (waiting === 0) setArrival((now) => (now?.key === key ? null : now));
        };
        arriving.start(arrived);
        setTimeout(arrived, Math.max(paces.settle.duration, paces.print.duration));
      });
    };

    const go = (way: Way, crossed: boolean) => {
      const now = latestSwipe.current;
      const { inFront, places, size, wide } = latest.current;
      const to = placeBeside(places, inFront, way);
      if (!to || now.at === "going") return;
      const from = now.at === "still" ? inFront : now.from;
      const names = now.at === "still" ? besideOf(inFront) : now.names;
      const width = now.at === "still" ? size.width : now.width;
      const paper = papers.current.size > 0;
      const going: Extract<Swipe, { at: "going" }> = {
        at: "going",
        from,
        width,
        names,
        way,
        to,
        crossed,
        paper,
      };
      setSwipe(going);
      const reduce = reducingMotion();
      const moves: Animated.CompositeAnimation[] = [];
      if (!crossed) moves.push(moveAt(gone, 1, paces.fade, false));
      if (paper) {
        moves.push(
          reduce
            ? moveAt(shown, 0, travelPace("out", true), false)
            : moveAt(away, sidesOf(way, wide).leaves, travelPace("out", false), false),
        );
      }
      Animated.parallel(moves).start(({ finished }) => {
        if (finished && latestSwipe.current === going) arrive(going);
      });
    };

    return {
      hold: (finger, time, width) => {
        const now = latestSwipe.current;
        const { idle, inFront, places } = latest.current;
        if (!idle || now.at === "going" || width <= 0) return false;
        rests.current = swipeRests(
          placeBeside(places, inFront, -1) !== null,
          placeBeside(places, inFront, 1) !== null,
        );
        drag.hold(width, finger.dx, time, finger.since);
        const along = drag.heldAt ?? 0;
        const crossed = wayAfterSwipe(rests.current, along, 0, letGoPoints.along) !== null;
        if (crossed !== (now.at !== "still" && now.crossed)) cross(crossed);
        setSwipe({
          at: "held",
          from: inFront,
          width,
          names: now.at === "still" ? besideOf(inFront) : now.names,
          way: wayOf(along),
          crossed,
        });
        return true;
      },
      follow: (finger, time) => {
        const now = latestSwipe.current;
        if (now.at !== "held") return;
        drag.follow(finger.dx, time);
        const along = drag.heldAt ?? 0;
        const crossed = wayAfterSwipe(rests.current, along, 0, letGoPoints.along) !== null;
        const way = wayOf(along);
        if (crossed !== now.crossed) cross(crossed);
        if (crossed !== now.crossed || way !== now.way) setSwipe({ ...now, way, crossed });
      },
      letGo: (time) => {
        const now = latestSwipe.current;
        if (now.at !== "held") return;
        const way = wayOf(drag.letGo(time));
        if (way === null) {
          if (now.crossed) cross(false);
          setSwipe({ ...now, at: "back", crossed: false });
          return;
        }
        go(way, now.crossed);
      },
      go: (way) => {
        const { idle } = latest.current;
        if (idle && latestSwipe.current.at === "still") go(way, false);
      },
    };
  }, [drag, gone, named, away, shown, setSwipe]);

  const width = swipe.at === "still" ? 0 : swipe.width;
  const along = drag.value;
  const printing = useMemo(
    () => (width > 0 ? swipedPrinting(along, gone, width) : null),
    [width, along, gone],
  );

  const say = useCallback((id: number, lies: boolean, at?: number) => {
    if (lies) papers.current.set(id, at ?? null);
    else papers.current.delete(id);
  }, []);
  const travelling = (swipe.at === "going" && swipe.paper) || arrival !== null;
  const deskWidth = size.width;
  const from = arrival?.relaid?.from ?? null;
  const paper = useMemo(
    () => ({ away, deskWidth, shown, say, travelling, from }),
    [away, deskWidth, shown, say, travelling, from],
  );

  const sayers = useRef(new Map<string, number>());
  const sayTitle = useCallback(
    (place: Place, by: number, title: PlaceTitle | null) => {
      const key = placeHref(place);
      if (title === null && sayers.current.get(key) !== by) return;
      if (title === null) sayers.current.delete(key);
      else sayers.current.set(key, by);
      sayAt(key, title);
    },
    [sayAt],
  );

  return useMemo(
    () => ({
      handle,
      swipe,
      inFront,
      titles,
      places,
      spaces,
      arrival,
      sayTitle,
      along,
      gone,
      named,
      printing,
      paper,
    }),
    [
      handle,
      swipe,
      inFront,
      titles,
      places,
      spaces,
      arrival,
      sayTitle,
      along,
      gone,
      named,
      printing,
      paper,
    ],
  );
}

/** How printing on the desk lies while a finger swipes it `along` a row `width` points wide, as a
 *  share of its width: drifted with the finger, at most `placeSwipe.drift` points, and faded by the
 *  let-go point, and gone as `gone` goes from 0 to 1. */
export function swipedPrinting(
  along: Animated.Value,
  gone: Animated.Value,
  width: number,
): Animated.WithAnimatedValue<ViewStyle> {
  const third = letGoPoints.along.goesOnAt;
  const drift = placeSwipe.drift / width;
  return {
    opacity: Animated.multiply(
      along.interpolate({
        inputRange: [-third, 0, third],
        outputRange: [placeSwipe.fadesTo, 1, placeSwipe.fadesTo],
        extrapolate: "clamp",
      }),
      gone.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
    ),
    transform: [
      {
        translateX: along.interpolate({
          inputRange: [-drift, 0, drift],
          outputRange: [-placeSwipe.drift, 0, placeSwipe.drift],
          extrapolate: "clamp",
        }),
      },
    ],
  };
}

function sidesOf(way: Way, wide: boolean): { leaves: Way; comes: Way } {
  if (wide) return { leaves: 1, comes: 1 };
  return { leaves: way === 1 ? -1 : 1, comes: way };
}

function titleOf(
  place: Place,
  titles: ReadonlyMap<string, PlaceTitle>,
  spaces: readonly Space[],
): PlaceTitle {
  return titles.get(placeHref(place)) ?? { title: placeName(place, spaces), at: null };
}

function sameTitle(a: PlaceTitle | null, b: PlaceTitle | null): boolean {
  if (a === null || b === null) return a === b;
  return a.title === b.title && a.at?.x === b.at?.x && a.at?.y === b.at?.y;
}

function titlesBeside(
  places: readonly Place[],
  place: Place,
  nameOf: (place: Place) => PlaceTitle,
): Record<Way, PlaceTitle | null> {
  const named = (way: Way) => {
    const beside = placeBeside(places, place, way);
    return beside ? nameOf(beside) : null;
  };
  return { 1: named(1), [-1]: named(-1) };
}

function usePlaceSwipeFrame(): { frame: PlaceSwipeFrame | null; place: Place | null } {
  return { frame: use(PlaceSwipeContext), place: useViewPlace() };
}

/** The swipe along the title row of the calling component's view, while that view is in front. */
export function usePlaceSwipeHandle(): SwipeHandle | null {
  const { frame, place } = usePlaceSwipeFrame();
  if (!frame || !place || !samePlace(place, frame.inFront)) return null;
  return frame.handle;
}

/** The titles of the places beside the calling component's view, each way, while it's in front. */
export function usePlacesBeside(): Readonly<Record<Way, PlaceTitle | null>> | null {
  const { frame, place } = usePlaceSwipeFrame();
  const titles = useSyncExternalStore(
    frame?.titles.subscribe ?? noTitlesSaid,
    frame?.titles.now ?? noTitles,
    frame?.titles.now ?? noTitles,
  );
  const inFront = frame !== null && place !== null && samePlace(place, frame.inFront);
  const places = frame?.places;
  const spaces = frame?.spaces;
  const front = frame?.inFront;
  return useMemo(() => {
    if (!inFront || !places || !spaces || !front) return null;
    return titlesBeside(places, front, (beside) => titleOf(beside, titles, spaces));
  }, [inFront, places, spaces, front, titles]);
}

const noneSaid: ReadonlyMap<string, PlaceTitle> = new Map();

const noTitles = () => noneSaid;

const noTitlesSaid = () => () => {};

function saidTitles() {
  let said: ReadonlyMap<string, PlaceTitle> = new Map();
  const listeners = new Set<() => void>();
  const titles: SaidTitles = {
    now: () => said,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const sayAt = (key: string, title: PlaceTitle | null) => {
    if (sameTitle(said.get(key) ?? null, title)) return;
    const next = new Map(said);
    if (title === null) next.delete(key);
    else next.set(key, title);
    said = next;
    for (const listener of listeners) listener();
  };
  return { titles, sayAt };
}

/** Tells the frame the title the calling component's view shows, `title`, printed `at` in its
 *  row, while `on`, so that a swipe toward the view's place names it as its title row will, such
 *  as by the day the Calendar shows, rather than by the place's name. */
export function useSayTitle(title: string, at: { x: number; y: number } | null, on: boolean) {
  const { frame, place } = usePlaceSwipeFrame();
  const say = frame?.sayTitle;
  const [by] = useState(() => {
    lastSayer += 1;
    return lastSayer;
  });
  const latestPlace = useRef(place);
  latestPlace.current = place;
  const key = place ? placeHref(place) : null;
  const x = at?.x ?? null;
  const y = at?.y ?? null;
  useEffect(() => {
    const place = latestPlace.current;
    if (!say || !place || key === null || !on) return;
    say(place, by, { title, at: x === null || y === null ? null : { x, y } });
    return () => say(place, by, null);
  }, [say, by, key, title, x, y, on]);
}

let lastSayer = 0;

const OnPaperContext = createContext(false);

/** Marks what's inside as on paper that lies over a list, or comes and goes from its pile, and
 *  travels with a swipe while it lies there, such as a phone's paper with its own title row. */
export const OnTravellingPaper = OnPaperContext.Provider;

/** Whether the calling component is on paper that lies over a list, or comes and goes from it. */
export function useOnTravellingPaper(): boolean {
  return use(OnPaperContext);
}

/** The swipe along the title row of the calling component's view, while a finger moves it or its
 *  place is opening, or null. */
export function useSwipeHere(): Exclude<Swipe, { at: "still" }> | null {
  const { frame, place } = usePlaceSwipeFrame();
  const swipe = frame?.swipe;
  if (!swipe || swipe.at === "still" || !place || !samePlace(place, swipe.from)) return null;
  return swipe;
}

/** The frame's values of the swipe along the title rows. */
export function useSwipeValues(): Pick<PlaceSwipeFrame, "along" | "gone" | "named"> | null {
  const frame = use(PlaceSwipeContext);
  return useMemo(
    () => (frame ? { along: frame.along, gone: frame.gone, named: frame.named } : null),
    [frame],
  );
}

/** How the desk's printing in the calling component's view lies while a finger swipes along its
 *  title row: drifted with the finger and fading, or null while nothing moves it. */
export function useLeavingPrint(): Animated.WithAnimatedValue<ViewStyle> | null {
  const { frame } = usePlaceSwipeFrame();
  return useSwipeHere() ? (frame?.printing ?? null) : null;
}

/** The arrival of the calling component's view, opened by a swipe along a title row, until it
 *  has printed. */
export function useArrival(): Arrival | null {
  const { frame, place } = usePlaceSwipeFrame();
  const arrival = frame?.arrival ?? null;
  return arrival && place && samePlace(arrival.to, place) ? arrival : null;
}

/** Whether the calling component's view has just opened from a swipe, and hasn't been painted
 *  since: what it prints waits, unprinted, to print once it has. */
export function useArriving(): boolean {
  const arrival = useArrival();
  const [painted, setPainted] = useState<number | null>(null);
  const arriving = arrival !== null && painted !== arrival.key;
  const key = arrival?.key;
  useEffect(() => {
    if (!arriving || key === undefined) return;
    let live = true;
    afterNextPaint(() => {
      if (live) setPainted(key);
    });
    return () => {
      live = false;
    };
  }, [arriving, key]);
  return arriving;
}

/** How what the calling component prints arrives with its view: unprinted, `waiting`, until the
 *  view has been painted, then `printed` from 0 to 1 at Print, or as a dissolve with Reduce Motion
 *  on. Null `printed` once it has printed. */
export function usePrintIn(): { waiting: boolean; printed: Animated.Value | null } {
  const arriving = useArriving();
  return { waiting: arriving, printed: usePrintAfter(arriving) };
}

/** How printing that waits unprinted while `waiting` prints once it no longer does: from 0 to 1 at
 *  Print, or as a dissolve with Reduce Motion on, then `then`. Null while it doesn't print. */
export function usePrintAfter(waiting: boolean, then?: () => void): Animated.Value | null {
  const [printed] = useState(() => new Animated.Value(1));
  const [printing, setPrinting] = useState(false);
  const waited = useRef(false);
  const latestThen = useRef(then);
  latestThen.current = then;
  useLayoutEffect(() => {
    if (waiting) {
      waited.current = true;
      return;
    }
    if (!waited.current) return;
    waited.current = false;
    printed.setValue(0);
    setPrinting(true);
    const move = moveAt(printed, 1, reducingMotion() ? paces.dissolve : paces.print, false);
    move.start(() => {
      setPrinting(false);
      latestThen.current?.();
    });
  }, [waiting, printed]);
  useEffect(() => () => printed.stopAnimation(), [printed]);
  return printing ? printed : null;
}

/** Lays the calling view's paper over a phone's list with `lay` before its first paint, when it
 *  opens from a swipe that left a paper lying over the list it came from. */
export function useLayOnArrival(lay: () => void) {
  const arrival = useArrival();
  const latestLay = useRef(lay);
  latestLay.current = lay;
  const key = arrival?.withPaper ? arrival.key : null;
  useLayoutEffect(() => {
    if (key !== null) latestLay.current();
  }, [key]);
}

let lastPaper = 0;

/** How the paper the calling component lays on the desk travels while `on`: `moving` off the
 *  desk and in with a swipe, or from where it lay as the layout changes, with what's `heldAcross`
 *  kept in place, or dissolving with Reduce Motion on. Null while its view isn't in front. */
export function usePaperTravel(on: boolean): {
  /** Measures where the paper lies on the desk, which sets how far it travels. */
  onLayout: (event: LayoutChangeEvent) => void;
  moving: {
    opacity: Animated.Value;
    translateX: Animated.AnimatedInterpolation<number>;
    heldAcross: Animated.AnimatedInterpolation<number>;
    zIndex: number;
  } | null;
} | null {
  const { frame, place } = usePlaceSwipeFrame();
  const [id] = useState(() => {
    lastPaper += 1;
    return lastPaper;
  });
  const [unseen] = useState(() => new Animated.Value(0));
  const inFront = frame !== null && place !== null && samePlace(place, frame.inFront);
  const lies = on && inFront;
  const say = frame?.paper.say;
  const [at, setAt] = useState<{ x: number; width: number } | null>(null);
  const x = at?.x;
  useEffect(() => {
    if (!say || !lies) return;
    say(id, true, x);
    return () => say(id, false);
  }, [say, lies, id, x]);
  const onLayout = useCallback(({ nativeEvent }: LayoutChangeEvent) => {
    const { x, width } = nativeEvent.layout;
    if (width > 0) setAt((now) => (now?.x === x && now.width === width ? now : { x, width }));
  }, []);
  const paper = frame?.paper;
  return useMemo(() => {
    if (!paper || !lies) return null;
    if (!paper.travelling) return { onLayout, moving: null };
    const reach = travelReach(at ?? { x: 0, width: paper.deskWidth }, paper.deskWidth, paper.from);
    const moving = {
      opacity: paper.from !== null && at === null ? unseen : paper.shown,
      translateX: paper.away.interpolate({ inputRange: [-1, 0, 1], outputRange: reach }),
      heldAcross: paper.away.interpolate({
        inputRange: [-1, 0, 1],
        outputRange: reach.map((points) => -points),
      }),
      zIndex: travellingLevel,
    };
    return { onLayout, moving };
  }, [paper, lies, at, onLayout, unseen]);
}

const travellingLevel = 2;

/** Whether the pile of papers in the calling component's view lies sunk out of sight: once a
 *  finger swiping its title row has passed the let-go point, as the place goes, and as the new
 *  place's view opens, before its pile rises. */
export function usePileAway(): boolean {
  const here = useSwipeHere();
  const arriving = useArriving();
  return arriving || (here !== null && (here.crossed || here.at === "going"));
}
