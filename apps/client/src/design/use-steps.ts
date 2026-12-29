import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { HostInstance } from "react-native";
import { elementOf } from "./moved-view";
import { followStepFingers, type StepFingers } from "./step-fingers";
import { Steps } from "./steps";
import { followSwiped, turnByTrackpad } from "./swiped-view";
import type { Turning } from "./turning";

/** What moves things side by side by steps, such as days. */
export type Stepping = Pick<Turning, "view" | "follow" | "swipes" | "turn" | "drop"> & {
  steps: Steps;
  /** The `ref` of what shows them, where a finger catches them while they move by themselves. */
  shows: (view: HostInstance | null) => void;
};

/** Moves things side by side by a swipe on them or on a trackpad: `at` says which one is first, and
 *  `onSettled` has another be. Each is `wide` points wide, and a swipe goes `most` of them at most. */
export function useSteps(
  at: number,
  onSettled: (at: number) => void,
  { wide, most }: { wide: number; most: number },
): Stepping {
  const latest = useRef(onSettled);
  latest.current = onSettled;
  const [steps] = useState(
    () => new Steps(at, { most, settled: (settledAt) => latest.current(settledAt) }),
  );
  const view = useRef<HostInstance>(null);
  const shown = useRef<HTMLElement | null>(null);
  const acts = useMemo(() => {
    let fingers: StepFingers | null = null;
    const turn = (by: number) => steps.turn(by);
    const follow = followSwiped(view, (element) => {
      const isOnSteps = (target: Node) => shown.current?.contains(target) === true;
      const now = followStepFingers(element, steps, isOnSteps);
      const stopTrackpad = turnByTrackpad(element, turn, () => false);
      fingers = now;
      return () => {
        now.stop();
        stopTrackpad();
      };
    });
    const shows = (seen: HostInstance | null) => {
      shown.current = seen && elementOf(seen);
    };
    return { follow, turn, shows, drop: () => fingers?.drop() };
  }, [steps]);
  useLayoutEffect(() => {
    steps.wide = wide;
  }, [steps, wide]);
  useLayoutEffect(() => steps.drawn(at), [steps, at]);
  return { view, swipes: {}, steps, ...acts };
}
