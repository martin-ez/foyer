import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated } from "react-native";
import { moveAt, reducingMotion } from "../design/motion";
import { paces, travelPace } from "../design/tokens";
import { turnLetGo } from "../page/page-turn";

const turnedPageWaitMs = 500;

/** A notebook's page turning, as `PageTurningContext` hands it to the page. */
export type PageTurn = {
  /** How far the page has turned: from -1, the page before lying over it, through 0, lying open,
   *  to 1, turned over to the next. */
  turn: Animated.Value;
  /** Whether the page is turning, or held by a swipe. */
  moving: boolean;
  /** Whether a finger turns the page, rather than a button. */
  byFinger: boolean;
  /** Turns the page back or on, from where it lies to the page that way. */
  step: (steps: -1 | 1) => void;
  /** Holds the page turned as far as a swipe has turned it. */
  drag: (turn: number) => void;
  /** Lets go of a page swiped to `turn`, moving `velocity` screen points a millisecond sideways: it
   *  turns the rest of the way, or falls back. */
  letGo: (turn: number, velocity: number) => void;
};

/** Turns the page `shown` back, when `canGoBack`, or on, when `canGoOn`, from where it lies to the
 *  page that way, and then calls `onTurned` with the way it turned, to show that page. The turn
 *  lies open again once a new page is shown. */
export function usePageTurn({
  canGoBack,
  canGoOn,
  shown,
  onTurned,
}: {
  canGoBack: boolean;
  canGoOn: boolean;
  shown: string | undefined;
  onTurned: (steps: -1 | 1) => void;
}): PageTurn {
  const [turn] = useState(() => new Animated.Value(0));
  const [moving, setMoving] = useState(false);
  const [byFinger, setByFinger] = useState(false);
  const latest = useRef({ canGoBack, canGoOn, onTurned });
  latest.current = { canGoBack, canGoOn, onTurned };
  const heading = useRef<-1 | 0 | 1 | null>(null);
  const waiting = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lieOpen = useMemo(
    () => () => {
      if (waiting.current) clearTimeout(waiting.current);
      waiting.current = null;
      heading.current = null;
      turn.stopAnimation();
      turn.setValue(0);
      setMoving(false);
    },
    [turn],
  );

  useLayoutEffect(
    function lieOpenOnTheNewPage() {
      if (shown !== undefined) lieOpen();
    },
    [shown, lieOpen],
  );

  return useMemo(() => {
    const settle = (to: -1 | 0 | 1, from: number, fingered: boolean) => {
      heading.current = to;
      const whole = fingered ? paces.travelIn : travelPace("in", reducingMotion());
      const pace = { ...whole, duration: whole.duration * Math.max(0.3, Math.abs(to - from)) };
      moveAt(turn, to, pace, false).start(({ finished }) => {
        if (!finished || heading.current !== to) return;
        if (to === 0) {
          heading.current = null;
          setMoving(false);
          return;
        }
        waiting.current = setTimeout(lieOpen, turnedPageWaitMs);
        latest.current.onTurned(to);
      });
    };
    const can = (steps: number) =>
      steps < 0 ? latest.current.canGoBack : steps > 0 ? latest.current.canGoOn : true;
    return {
      turn,
      moving,
      byFinger,
      step: (steps) => {
        if (heading.current !== null || !can(steps)) return;
        setMoving(true);
        setByFinger(false);
        settle(steps, 0, false);
      },
      drag: (value) => {
        if (heading.current !== null && heading.current !== 0) return;
        heading.current = null;
        turn.stopAnimation();
        setMoving(true);
        setByFinger(true);
        turn.setValue(can(value) ? value : 0);
      },
      letGo: (value, velocity) => {
        if (heading.current !== null) return;
        const to = turnLetGo(can(value) ? value : 0, velocity);
        settle(to, value, true);
      },
    };
  }, [turn, moving, byFinger, lieOpen]);
}
