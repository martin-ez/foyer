import { useLayoutEffect, useRef } from "react";
import {
  fewestKeyframesOf,
  keyframesOf,
  type MovedLook,
  type MovedStyle,
  type Run,
  styleAt,
  valueOfRun,
} from "./moved-look";
import { movesAreInstant } from "./reduced-motion";
import { holdMoving } from "./stillness";
import type { Pace } from "./tokens";

/** What a motion moves: an element on the page, or anything that takes styles and runs keyframes
 *  as an element does. */
export type MovedElement = {
  style: { transform: string; opacity: string };
  animate: (keyframes: Keyframe[], options: KeyframeAnimationOptions) => Animation;
};

type Bound = { element: MovedElement; look: MovedLook; animation: Animation | null };

type Running = Run & { started: number; still: () => void; then?: () => void };

/** A value that moves the views bound to it. A move runs on the browser's compositor, so it keeps
 *  its pace however busy the page is, and a finger's place is written straight to the views,
 *  without React. */
export class Motion {
  #value: number;
  #bound = new Set<Bound>();
  #running: Running | null = null;
  #landing: ReturnType<typeof setTimeout> | null = null;

  constructor(value: number) {
    this.#value = value;
  }

  /** The value now, partway through a move if one is running. */
  get value(): number {
    const running = this.#running;
    return running ? valueOfRun(running, this.#shareGone(running)) : this.#value;
  }

  /** Puts the value at `value` at once, in place of a move that's running. */
  set(value: number) {
    this.#rest(value);
  }

  /** Moves the value to `to` at `pace` from wherever it is now, and all that's bound to it together,
   *  then calls `then`, unless another move takes its place first. With reduced motion it's there
   *  at once. */
  to(to: number, pace: Pace, then?: () => void) {
    if (movesAreInstant()) this.#arrive(to, then);
    else this.fade(to, pace, then);
  }

  /** Moves the value to `to` as `to` does, also with reduced motion, for what only fades and stays
   *  where it is. */
  fade(to: number, pace: Pace, then?: () => void) {
    const from = this.value;
    if (from === to) {
      this.#arrive(to, then);
      return;
    }
    this.#rest(from);
    const running = { from, to, pace, started: performance.now(), still: holdMoving(), then };
    this.#running = running;
    for (const bound of this.#bound) this.#animate(bound, running, 0);
    this.#landing = setTimeout(() => this.#arrive(to, then), pace.duration);
  }

  /** Moves `element` with the value as `look` says, until what it gives is called, which leaves
   *  the element as its own styles say. */
  bind(element: MovedElement, look: MovedLook): () => void {
    const bound: Bound = { element, look, animation: null };
    this.#bound.add(bound);
    write(element, styleAt(look, this.value));
    const running = this.#running;
    if (running) this.#animate(bound, running, this.#shareGone(running));
    return () => {
      this.#bound.delete(bound);
      bound.animation?.cancel();
      write(element, { transform: "", opacity: "" });
    };
  }

  #arrive(value: number, then?: () => void) {
    this.#rest(value);
    then?.();
  }

  #rest(value: number) {
    if (this.#landing) clearTimeout(this.#landing);
    this.#landing = null;
    this.#running?.still();
    this.#running = null;
    this.#value = value;
    for (const bound of this.#bound) {
      write(bound.element, styleAt(bound.look, value));
      bound.animation?.cancel();
      bound.animation = null;
    }
  }

  #animate(bound: Bound, running: Running, share: number) {
    bound.animation = bound.element.animate(keyframesOf(bound.look, running, share), {
      duration: running.pace.duration * (1 - share),
      fill: "forwards",
    });
  }

  #shareGone(running: Running): number {
    return Math.min(1, (performance.now() - running.started) / running.pace.duration);
  }
}

/** A motion that starts at `value`, and moves to it at `pace` whenever it changes. */
export function useMotionTo(value: number, pace: Pace): Motion {
  const kept = useRef<Motion>(null);
  kept.current ??= new Motion(value);
  const motion = kept.current;
  useLayoutEffect(() => motion.to(value, pace), [motion, value, pace]);
  return motion;
}

/** Moves an element once from how `look` starts to how it ends, where its own styles have it. */
export function moveOnce(element: MovedElement, pace: Pace, look: MovedLook) {
  if (movesAreInstant()) return;
  const { duration } = pace;
  element.animate(fewestKeyframesOf(look, { from: 0, to: 1, pace }), { duration });
  setTimeout(holdMoving(), duration);
}

/** Moves an element as `look` says, over and over, until what it gives is called. The page counts as
 *  still meanwhile, as this never ends. With reduced motion it doesn't move. */
export function moveOnAndOn(element: MovedElement, pace: Pace, look: MovedLook): () => void {
  if (movesAreInstant()) return () => {};
  const { duration } = pace;
  const keyframes = keyframesOf(look, { from: 0, to: 1, pace });
  let animation: Animation;
  let timer: ReturnType<typeof setTimeout>;
  const again = () => {
    animation = element.animate(keyframes, { duration, id: "on" });
    timer = setTimeout(again, duration);
  };
  again();
  return () => {
    clearTimeout(timer);
    animation.cancel();
  };
}

function write(element: MovedElement, { transform, opacity }: MovedStyle) {
  if (transform !== undefined) element.style.transform = transform;
  if (opacity !== undefined) element.style.opacity = opacity;
}
