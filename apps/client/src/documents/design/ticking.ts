import { useLayoutEffect, useRef } from "react";
import { curveAt } from "./curve";
import { Motion } from "./motion";
import type { Track } from "./moved-look";
import { type Curve, type Pace, paces } from "./tokens";

const { tick, crossOut } = paces;
const even: Curve = [0, 0, 1, 1];
const fullyDrawn = 1_000_000;

/** How much of a tick is drawn, by the milliseconds since the pen started. */
export const tickDrawn = during(0, tick);

/** How much of the line through an item's words is drawn, on their line `index`, by the
 *  milliseconds since the pen started. */
export function lineDrawn(index: number): Track {
  return during(tick.duration + index * crossOut.duration, crossOut);
}

/** How long it takes to tick an item whose name takes `lines` lines, in milliseconds. */
export function tickingTakes(lines: number): number {
  return tick.duration + lines * crossOut.duration;
}

/** The pen that ticks an item. `motion` holds the milliseconds since it started, and `lines` how
 *  many lines the item's name takes, which the name sets. */
export type Ticking = { motion: Motion; lines: { current: number } };

/** The pen that ticks an item: it draws as the item becomes `done`, and has drawn it already if the
 *  item was done before it was shown. */
export function useTicking(done: boolean): Ticking {
  const kept = useRef<Ticking & { done: boolean }>(null);
  kept.current ??= { motion: new Motion(done ? fullyDrawn : 0), lines: { current: 1 }, done };
  const ticking = kept.current;
  useLayoutEffect(() => {
    if (ticking.done === done) return;
    ticking.done = done;
    ticking.motion.set(0);
    if (!done) return;
    const duration = tickingTakes(ticking.lines.current);
    ticking.motion.to(duration, { duration, curve: even }, () => ticking.motion.set(fullyDrawn));
  }, [ticking, done]);
  return ticking;
}

function during(from: number, pace: Pace): Track {
  const shares = [0, 0.25, 0.5, 0.75, 1];
  return {
    at: shares.map((share) => from + share * pace.duration),
    is: shares.map((share) => curveAt(pace.curve, share)),
  };
}
