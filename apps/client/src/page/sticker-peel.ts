import { useEffect, useMemo, useRef, useState } from "react";
import { Animated } from "react-native";
import { moveAt, useReduceMotion } from "../design/motion";
import { paces, peeling } from "../design/tokens";
import type { Point } from "./sheet-camera";

/** How a sticker carried off its page looks, as its view's style adds it: how far it has faded,
 *  how much it has shrunk, and how far it lies from its place while it goes back to it. */
export type PeelLook = {
  opacity: Animated.AnimatedInterpolation<number> | null;
  /** Where it lies from its place, before it's lifted or turned. */
  moved: ReturnType<Animated.ValueXY["getTranslateTransform"]> | null;
  /** How much it has shrunk, after it's lifted or turned. */
  shrunk: { scale: Animated.AnimatedInterpolation<number> }[];
};

/** A sticker carried off its page and let go there. It shows it's off while a finger holds it
 *  there, peels away, or goes back to its place. */
export type StickerPeel = {
  look: PeelLook;
  /** Shows the sticker off its page, or back on it, at Fade. */
  off(isOff: boolean): void;
  /** Peels the sticker away where it lies, shrinking as it fades, then calls `then`. */
  away(then: () => void): void;
  /** Glides the sticker back to its place from `from`, how far from its place it was let go. */
  home(from: Point): void;
};

/** How a sticker on a page peels off it, or goes back to its place when it can't. */
export function useStickerPeel(): StickerPeel {
  const reduce = useReduceMotion();
  const [peel] = useState(() => new Animated.Value(0));
  const [from] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const [peeled, setPeeled] = useState(false);
  const [going, setGoing] = useState(false);
  const running = useRef<Animated.CompositeAnimation[]>([]);
  useEffect(
    () => () => {
      for (const move of running.current) move.stop();
    },
    [],
  );
  const run = (move: Animated.CompositeAnimation, then?: (finished: boolean) => void) => {
    running.current.push(move);
    move.start(({ finished }) => {
      running.current = running.current.filter((each) => each !== move);
      then?.(finished);
    });
  };
  const latest = useRef(reduce);
  latest.current = reduce;
  const look = useMemo<PeelLook>(
    () => ({
      opacity: peeled
        ? peel.interpolate({ inputRange: [0, 1, 2], outputRange: [1, peeling.off, 0] })
        : null,
      moved: going ? from.getTranslateTransform() : null,
      shrunk:
        peeled && !reduce
          ? [
              {
                scale: peel.interpolate({
                  inputRange: [0, 1, 2],
                  outputRange: [1, 1, peeling.scale],
                }),
              },
            ]
          : [],
    }),
    [peel, from, peeled, going, reduce],
  );
  return {
    look,
    off: (isOff) => {
      if (isOff) setPeeled(true);
      run(moveAt(peel, isOff ? 1 : 0, paces.fade, false), (finished) => {
        if (finished && !isOff) setPeeled(false);
      });
    },
    away: (then) => {
      setPeeled(true);
      const pace = latest.current ? paces.dissolve : paces.travelOut;
      run(moveAt(peel, 2, pace, false), () => then());
    },
    home: (at) => {
      peel.setValue(0);
      setPeeled(false);
      if (latest.current) return;
      from.setValue(at);
      setGoing(true);
      run(moveAt(from, { x: 0, y: 0 }, paces.settle, false), (finished) => {
        if (finished) setGoing(false);
      });
    },
  };
}
