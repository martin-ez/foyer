import { curveAt } from "./curve";
import type { Pace } from "./tokens";

/** A number that follows a motion's value: `is[i]` where the value is `at[i]`, in a straight line
 *  between them, and staying as it is past the first and the last. */
export type Track = { at: readonly number[]; is: readonly number[] };

/** How a view follows a motion: where it lies, its scale, how much wider and taller still than its
 *  scale it's drawn, how many degrees it's turned, and how much it shows. Nothing else moves, so
 *  that a move never lays the page out or paints it again. */
export type MovedLook = Partial<
  Record<"translateX" | "translateY" | "scale" | "widen" | "heighten" | "turn" | "opacity", Track>
>;

/** A look's style at one moment, as CSS writes it. */
export type MovedStyle = { transform?: string; opacity?: string };

/** A move of a motion's value from `from` to `to` at `pace`. */
export type Run = { from: number; to: number; pace: Pace };

/** A track from `from`, where the value is 0, to `to`, where it's 1. */
export function track(from: number, to: number): Track {
  return { at: [0, 1], is: [from, to] };
}

/** A track through what `at` gives for `steps` values from 0 to 1, for what follows a motion in some
 *  way of its own. */
export function trackThrough(at: (value: number) => number, steps: number): Track {
  const values = Array.from({ length: steps + 1 }, (_, index) => index / steps);
  return { at: values, is: values.map(at) };
}

/** Where `track` is when the value is `value`. */
export function trackAt({ at, is }: Track, value: number): number {
  const last = at.length - 1;
  if (value <= (at[0] ?? 0)) return is[0] ?? 0;
  if (value >= (at[last] ?? 0)) return is[last] ?? 0;
  const next = at.findIndex((place) => place > value);
  const from = at[next - 1] ?? 0;
  const share = (value - from) / ((at[next] ?? 1) - from);
  return (is[next - 1] ?? 0) * (1 - share) + (is[next] ?? 0) * share;
}

/** How a view with `look` lies when its motion's value is `value`. */
export function styleAt(look: MovedLook, value: number): MovedStyle {
  const { translateX, translateY, scale, widen, heighten, turn, opacity } = look;
  const moves = [
    (translateX || translateY) &&
      `translate(${at(translateX, value)}px, ${at(translateY, value)}px)`,
    turn && `rotate(${at(turn, value)}deg)`,
    (scale || widen || heighten) &&
      `scale(${at(scale, value, 1) * at(widen, value, 1)}, ${at(scale, value, 1) * at(heighten, value, 1)})`,
  ].filter(Boolean);
  return {
    ...(moves.length > 0 ? { transform: moves.join(" ") } : {}),
    ...(opacity ? { opacity: String(at(opacity, value)) } : {}),
  };
}

/** Where `run` has taken its value once `share` of its time has gone by. */
export function valueOfRun({ from, to, pace }: Run, share: number): number {
  return from + (to - from) * curveAt(pace.curve, share);
}

const frameMilliseconds = 1000 / 60;
const precision = 10_000;

/** The keyframes that move a view with `look` through what's left of `run` after `share` of its
 *  time, a frame apart, so that the browser's compositor follows the curve on its own. */
export function keyframesOf(
  look: MovedLook,
  run: Run,
  share = 0,
): (MovedStyle & { offset: number })[] {
  const left = Math.max(0, 1 - share);
  const count = Math.max(2, Math.ceil((run.pace.duration * left) / frameMilliseconds) + 1);
  return Array.from({ length: count }, (_, index) => {
    const offset = index / (count - 1);
    return { ...styleAt(look, valueOfRun(run, share + offset * left)), offset };
  });
}

/** The keyframes of a whole `run` for a view that moves on its own: only where it starts and ends
 *  when its curve says the rest, which start sooner than those a frame apart. */
export function fewestKeyframesOf(
  look: MovedLook,
  run: Run,
): (MovedStyle & { offset: number; easing?: string })[] {
  if (!isStraight(look)) return keyframesOf(look, run);
  return [
    { ...styleAt(look, run.from), offset: 0, easing: `cubic-bezier(${run.pace.curve})` },
    { ...styleAt(look, run.to), offset: 1 },
  ];
}

function isStraight(look: MovedLook): boolean {
  const { scale, widen, heighten } = look;
  const isEven = ({ at }: Track) => at.length === 2 && at[0] === 0 && at[1] === 1;
  return Object.values(look).every(isEven) && [scale, widen, heighten].filter(Boolean).length < 2;
}

function at(track: Track | undefined, value: number, without = 0): number {
  return track ? Math.round(trackAt(track, value) * precision) / precision : without;
}
