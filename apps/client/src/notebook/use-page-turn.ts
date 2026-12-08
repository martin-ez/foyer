import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing } from "react-native";
import { turnLetGo } from "../page/page-turn";

const wholeTurnMs = 320;

const turnedPageWaitMs = 500;

/** A notebook's page turning, as `PageTurningContext` hands it to the page. */
export type PageTurn = {
  /** How far the page has turned: from -1, the page before lying over it, through 0, lying open,
   *  to 1, turned over to the next. */
  turn: Animated.Value;
  /** Whether the page is turning, or held by a swipe. */
  moving: boolean;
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
    const settle = (to: -1 | 0 | 1, from: number) => {
      heading.current = to;
      Animated.timing(turn, {
        toValue: to,
        duration: wholeTurnMs * Math.max(0.3, Math.abs(to - from)),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start(({ finished }) => {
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
      step: (steps) => {
        if (heading.current !== null || !can(steps)) return;
        setMoving(true);
        settle(steps, 0);
      },
      drag: (value) => {
        if (heading.current !== null && heading.current !== 0) return;
        heading.current = null;
        turn.stopAnimation();
        setMoving(true);
        turn.setValue(can(value) ? value : 0);
      },
      letGo: (value, velocity) => {
        if (heading.current !== null) return;
        const to = turnLetGo(can(value) ? value : 0, velocity);
        settle(to, value);
      },
    };
  }, [turn, moving, lieOpen]);
}
