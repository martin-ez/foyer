import {
  type RefObject,
  startTransition,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { HostInstance, ViewProps } from "react-native";
import { fingerHolds } from "../frame/finger";
import { Store } from "../frame/store";
import { useFingerOn } from "./finger-on";
import { leftEdge } from "./left-edge";
import { Motion } from "./motion";
import type { MovedLook } from "./moved-look";
import { elementOf } from "./moved-view";
import { paces } from "./tokens";
import { takesFinger } from "./views";

const takesHold = 10;
const flick = { points: 24, speed: 0.3 };
const wheel = { turns: 30, restsAfter: 160 };
const givesPastEnd = 0.2;

/** What turns something such as a month to the one before or after it. */
export type Turning = {
  /** The view that's swiped, which is as wide as each month in it. */
  view: RefObject<HostInstance | null>;
  /** The `ref` of the view that's swiped, which follows it when another takes its place. The browser
   *  never goes back or forward by a trackpad's swipe on it. */
  follow: (view: HostInstance | null) => void;
  /** What moves the months in it, and how they lie as it does. */
  shift: { motion: Motion; look: MovedLook };
  /** Whether it's on its way between two of them, by a finger or by itself. */
  isOnWay: Store<boolean>;
  swipes: ViewProps;
  /** Turns to the one after, or to the one before for -1. */
  turn: (by: number) => void;
  /** Lets go of a swipe that began, for something else to take the finger. */
  drop: () => void;
};

const always = () => true;

/** Turns something by a swipe on it or on a trackpad: `at` says which one is shown, and `onTurned`
 *  shows the one after, or the one before for -1. */
export function useTurning(
  at: string,
  onTurned: (by: number) => void,
  {
    past = 0.3,
    byWheel = false,
    byTouch = false,
    hasMore = always as (by: number) => boolean,
    canSwipe = always,
    onTurning,
  }: {
    /** The share of the width past which a swipe turns it. A quick one always does. */
    past?: number;
    /** Whether a mouse's wheel turns it too. */
    byWheel?: boolean;
    /** Whether only a finger can swipe it, and not a mouse. */
    byTouch?: boolean;
    /** Whether there's one to turn to that way. Where there's none, it only gives a little. */
    hasMore?: (by: number) => boolean;
    /** Whether a swipe may start now. */
    canSwipe?: () => boolean;
    /** Hears of a turn as it starts. */
    onTurning?: (by: number) => void;
  } = {},
): Turning {
  const view = useRef<HostInstance>(null);
  const [motion] = useState(() => new Motion(0));
  const [isOnWay] = useState(() => new Store(false));
  const finger = useFingerOn();
  const [width, setWidth] = useState(0);
  const now = { onTurned, width, past, byWheel, byTouch, hasMore, canSwipe, onTurning };
  const latest = useRef(now);
  latest.current = now;

  const acts = useMemo(() => {
    let pull: { x: number; last: number; at: number; holds: boolean } | null = null;
    let going: number | null = null;
    let isLanding = false;
    const waiting: number[] = [];
    let rolled = { by: 0, at: 0, hasTurned: false };
    let swiped = false;
    const takeHold = () => {
      finger.landed();
      fingerHolds.set("sheet");
    };
    const lifted = () => {
      finger.lifted();
      if (fingerHolds.get() === "sheet") fingerHolds.set(null);
    };
    const land = () => {
      const by = going;
      if (by === null) return;
      going = null;
      isLanding = true;
      latest.current.onTurned(by);
    };
    const goBack = () => motion.to(0, paces.turn, () => isOnWay.set(false));
    const turn = (by: number) => {
      if (going !== null || isLanding) {
        waiting.push(by);
        land();
        return;
      }
      if (!latest.current.hasMore(by)) return goBack();
      going = by;
      isOnWay.set(true);
      latest.current.onTurning?.(by);
      motion.to(-by, paces.turn, land);
    };
    const letGo = (x: number, now: number) => {
      const from = pull;
      pull = null;
      if (!from?.holds) return;
      const moved = x - from.x;
      const isFlick =
        Math.abs(moved) > flick.points && Math.abs(moved) / (now - from.at) > flick.speed;
      const { width, past } = latest.current;
      if (isFlick || Math.abs(moved) > width * past) turn(moved < 0 ? 1 : -1);
      else goBack();
      lifted();
    };
    const swipes = {
      ...takesFinger(() => pull?.holds === true),
      onPointerDown: ({ nativeEvent: { pageX, pointerType }, timeStamp }) => {
        if (pull?.holds) return;
        swiped = false;
        const isElsewhere = pageX < leftEdge || !latest.current.canSwipe();
        const isMouse = latest.current.byTouch && pointerType === "mouse";
        pull =
          isElsewhere || isMouse ? null : { x: pageX, last: pageX, at: timeStamp, holds: false };
      },
      onPointerMove: ({ nativeEvent: { pageX, pointerId } }) => {
        if (!pull) return;
        pull.last = pageX;
        const moved = pageX - pull.x;
        if (!pull.holds && Math.abs(moved) < takesHold) return;
        if (!pull.holds && fingerHolds.get() !== null) {
          pull = null;
          return;
        }
        if (!pull.holds) {
          pull.holds = true;
          swiped = true;
          takeHold();
          land();
          if (view.current) elementOf(view.current).setPointerCapture(pointerId);
        }
        const { width, hasMore } = latest.current;
        const share = Math.max(-1, Math.min(1, moved / (width || 1)));
        isOnWay.set(true);
        motion.set(hasMore(-Math.sign(moved)) ? share : share * givesPastEnd);
      },
      onPointerUp: ({ nativeEvent: { pageX }, timeStamp }) => letGo(pageX, timeStamp),
      onPointerCancel: ({ timeStamp }) => letGo(pull?.last ?? 0, timeStamp),
      onClickCapture: (event: { stopPropagation: () => void }) => {
        if (swiped) event.stopPropagation();
      },
    } as ViewProps;
    const roll = (event: WheelEvent) => {
      const { deltaX, deltaY, ctrlKey: pinches, timeStamp } = event;
      if (pinches) return;
      const isAside = Math.abs(deltaX) >= Math.abs(deltaY);
      const by = isAside ? deltaX : latest.current.byWheel ? deltaY : 0;
      if (by !== 0) event.preventDefault();
      const isRested = timeStamp - rolled.at > wheel.restsAfter;
      const { by: before, hasTurned } = isRested ? { by: 0, hasTurned: false } : rolled;
      rolled = { by: before + by, at: timeStamp, hasTurned };
      if (hasTurned || Math.abs(rolled.by) < wheel.turns) return;
      rolled.hasTurned = true;
      turn(rolled.by > 0 ? 1 : -1);
    };
    let letGoOfView = () => {};
    const follow = (shown: HostInstance | null) => {
      letGoOfView();
      letGoOfView = () => {};
      view.current = shown;
      if (!shown) return;
      const element = elementOf(shown);
      const look = () => setWidth(element.offsetWidth);
      look();
      const sizes = new ResizeObserver(look);
      sizes.observe(element);
      element.addEventListener("wheel", roll, { passive: false });
      letGoOfView = () => {
        sizes.disconnect();
        element.removeEventListener("wheel", roll);
      };
    };
    const drop = () => {
      pull = null;
      lifted();
      if (going !== null) return;
      motion.set(0);
      isOnWay.set(false);
    };
    const landed = () => {
      isLanding = false;
      motion.set(0);
      isOnWay.set(false);
      const by = waiting.shift();
      if (by !== undefined) turn(by);
    };
    return { follow, swipes, turn, drop, landed, lifted };
  }, [motion, isOnWay, finger]);
  useEffect(() => acts.lifted, [acts]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another one starts in its place.
  useLayoutEffect(() => acts.landed(), [acts, at]);
  const look = { translateX: { at: [-1, 1], is: [-width, width] } };
  return {
    view,
    follow: acts.follow,
    shift: { motion, look },
    isOnWay,
    swipes: acts.swipes,
    turn: acts.turn,
    drop: acts.drop,
  };
}

/** Which of the one shown and those on its sides to draw, in order: the sides wait until there's
 *  time for them, so that they never hold up the one shown. `beside` gives the one that's `by`
 *  after another. */
export function useAround(at: string, beside: (at: string, by: number) => string): string[] {
  const readyAround = useDeferredValue<string | null>(at, null);
  if (readyAround === null) return [at];
  const around = [-1, 0, 1].map((by) => beside(at, by));
  const ready = [-1, 0, 1].map((by) => beside(readyAround, by));
  return around.filter((each) => each === at || ready.includes(each));
}

/** How many of the `all` parts of something that turns to draw, such as the weeks of a month: all of
 *  them on the one shown, and one more at a time on those beside it, so that no frame waits for the
 *  whole of one. */
export function usePartByPart(all: number, isShown: boolean): number {
  const [count, setCount] = useState(isShown ? all : 1);
  if (isShown && count < all) setCount(all);
  useEffect(() => {
    if (count < all) startTransition(() => setCount(count + 1));
  }, [count, all]);
  return isShown ? all : Math.min(count, all);
}
