import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Animated } from "react-native";
import { reducingMotion } from "../design/motion";
import { PaperDrag } from "../design/paper-drag";
import { letGoPoints, travelPace } from "../design/tokens";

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
  /** Whether the page is turning on its own, so a touch would stop it where it is: not while it
   *  dissolves to the next with Reduce Motion on. */
  catches: () => boolean;
  /** Takes hold of the page where it lies, stopping it if it's turning, for a swipe across a page
   *  `width` points wide on the screen that touched at `since` and has gone `dx` points by `time`,
   *  in milliseconds, as the touch's events tell them. */
  hold: (width: number, dx: number, time: number, since: number) => void;
  /** Turns the page with the swipe, `dx` points sideways since the finger touched, at `time`. */
  follow: (dx: number, time: number) => void;
  /** Lets go of the page at `time`, at the finger's speed: it turns the rest of the way, or falls
   *  back. */
  letGo: (time: number) => void;
};

/** Turns the page `shown` back, when `canGoBack`, or on, when `canGoOn`, by a swipe or on its own,
 *  then calls `onTurned` with the way it turned, to show that page, and lies open again once it's
 *  shown. A touch while it turns stops it under the finger. Swiped on past the last page, it gives
 *  only a share of the pull, over the back cover, and falls back. */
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
  const [moving, setMoving] = useState(false);
  const [byFinger, setByFinger] = useState(false);
  const latest = useRef({ canGoBack, canGoOn, onTurned });
  latest.current = { canGoBack, canGoOn, onTurned };
  const turned = useRef(false);
  const dissolves = useRef(false);
  const waiting = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [drag] = useState(
    () =>
      new PaperDrag(0, {
        rests: () => [latest.current.canGoBack ? -1 : 0, 0, latest.current.canGoOn ? 1 : 0],
        letGoAt: letGoPoints.turn,
        ends: { first: "stop", last: "slow" },
        onRest: (rest) => {
          if (rest === 0) {
            setMoving(false);
            return;
          }
          turned.current = true;
          waiting.current = setTimeout(lieOpen, turnedPageWaitMs);
          latest.current.onTurned(rest < 0 ? -1 : 1);
        },
      }),
  );

  const lieOpen = useMemo(
    () => () => {
      if (waiting.current) clearTimeout(waiting.current);
      waiting.current = null;
      turned.current = false;
      drag.restAt(0);
      setMoving(false);
    },
    [drag],
  );

  useLayoutEffect(
    function lieOpenOnTheNewPage() {
      if (shown !== undefined) lieOpen();
    },
    [shown, lieOpen],
  );

  return useMemo(() => {
    const can = (steps: number) =>
      steps < 0 ? latest.current.canGoBack : steps > 0 ? latest.current.canGoOn : true;
    return {
      turn: drag.value,
      moving,
      byFinger,
      step: (steps) => {
        if (turned.current || drag.moving || drag.held || !can(steps)) return;
        setMoving(true);
        setByFinger(false);
        dissolves.current = reducingMotion();
        drag.moveTo(steps, travelPace("in", dissolves.current));
      },
      catches: () => drag.moving && !dissolves.current,
      hold: (width, dx, time, since) => {
        if (turned.current) return;
        dissolves.current = false;
        setMoving(true);
        setByFinger(true);
        drag.hold(-width, dx, time, since);
      },
      follow: (dx, time) => drag.follow(dx, time),
      letGo: (time) => {
        drag.letGo(time);
      },
    };
  }, [drag, moving, byFinger]);
}
