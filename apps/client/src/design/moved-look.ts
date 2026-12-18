import type { Curve, Pace } from "./tokens";

/** A number that follows a motion's value: `is[i]` where the value is `at[i]`, in a straight line
 *  between them and carrying on past the ends, as `Animated`'s `interpolate` does. */
export type Track = { at: readonly number[]; is: readonly number[] };

/** How a view looks as a motion's value changes: how far it's moved, how much it's grown, every way
 *  or only in width or height, and how much it shows. Nothing else, so that a move never lays the
 *  page out or paints it again. */
export type MovedLook = Partial<
  Record<"translateX" | "translateY" | "scale" | "scaleX" | "scaleY" | "opacity", Track>
>;

/** A look's style at one moment, as CSS writes it. */
export type MovedStyle = { transform?: string; opacity?: string };

/** A move of a motion's value from `from` to `to` at `pace`. */
export type Run = { from: number; to: number; pace: Pace };

const eases: Record<Curve, (t: number) => number> = {
  arrive: (t) => 1 - (1 - t) ** 3,
  leave: (t) => t ** 3,
  even: (t) => t,
};

/** Where `track` is when the value is `value`. */
export function trackAt({ at, is }: Track, value: number): number {
  const last = at.length - 1;
  if (last < 1) return is[0] ?? 0;
  let index = 0;
  while (index < last - 1 && value > (at[index + 1] ?? 0)) index += 1;
  const from = at[index] ?? 0;
  const to = at[index + 1] ?? 0;
  const share = to === from ? 0 : (value - from) / (to - from);
  return (is[index] ?? 0) + share * ((is[index + 1] ?? 0) - (is[index] ?? 0));
}

/** How a view with `look` lies when its motion's value is `value`. */
export function styleAt(look: MovedLook, value: number): MovedStyle {
  const { translateX, translateY, scale, scaleX, scaleY, opacity } = look;
  const moves = [
    translateX && `translateX(${trackAt(translateX, value)}px)`,
    translateY && `translateY(${trackAt(translateY, value)}px)`,
    scale && `scale(${trackAt(scale, value)})`,
    scaleX && `scaleX(${trackAt(scaleX, value)})`,
    scaleY && `scaleY(${trackAt(scaleY, value)})`,
  ].filter((move) => typeof move === "string");
  return {
    ...(moves.length > 0 ? { transform: moves.join(" ") } : {}),
    ...(opacity ? { opacity: String(trackAt(opacity, value)) } : {}),
  };
}

/** Where `run` has taken its value once `share` of its time has gone by. */
export function valueOfRun({ from, to, pace }: Run, share: number): number {
  const done = Math.min(1, Math.max(0, share));
  return from + (to - from) * eases[pace.curve](done);
}

const frameMilliseconds = 1000 / 60;

/** The keyframes that move a view with `look` through what's left of `run` after `share` of its
 *  time, a screen's frame apart, so that the compositor follows the pace's curve on its own. */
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
