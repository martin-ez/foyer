import {
  keyframesOf,
  type MovedLook,
  type MovedStyle,
  type Run,
  styleAt,
  valueOfRun,
} from "./moved-look";
import { holdMoving } from "./stillness";
import type { Pace } from "./tokens";

/** What a motion moves: a view's element on the page, or anything that takes styles and runs
 *  keyframes as an element does. */
export type MovedElement = {
  style: { transform: string; opacity: string };
  animate: (keyframes: Keyframe[], options: KeyframeAnimationOptions) => Animation;
};

type Bound = { element: MovedElement; look: MovedLook; animation: Animation | null };

type Running = Run & {
  started: number;
  moving: () => void;
  then?: (result: { finished: boolean }) => void;
};

/** A value that moves the views bound to it, as `MovedView` binds them. On the web, a move runs on the
 *  compositor, so it keeps its pace however busy the page is, and setting the value writes the
 *  views' styles straight away, without React. */
export class Motion {
  #value: number;
  #bound = new Set<Bound>();
  #running: Running | null = null;
  #done: ReturnType<typeof setTimeout> | null = null;

  constructor(value: number) {
    this.#value = value;
  }

  /** The value now, partway through a move if one is running. */
  get value(): number {
    const running = this.#running;
    return running ? valueOfRun(running, this.#shareGone(running)) : this.#value;
  }

  /** Puts the value at `value` at once, stopping a move that's running. */
  set(value: number) {
    this.stop();
    this.#value = value;
    for (const bound of this.#bound) write(bound.element, styleAt(bound.look, value));
  }

  /** Stops a move that's running where it has got to. Its `then` hears it didn't finish. */
  stop() {
    const running = this.#running;
    if (!running) return;
    const value = this.value;
    this.#end();
    this.#value = value;
    for (const bound of this.#bound) {
      write(bound.element, styleAt(bound.look, value));
      bound.animation?.cancel();
      bound.animation = null;
    }
    running.then?.({ finished: false });
  }

  /** Moves the value to `to` at `pace`, then calls `then`, as `Animated`'s moves do. */
  to(to: number, pace: Pace, then?: (result: { finished: boolean }) => void) {
    const from = this.value;
    this.stop();
    if (pace.duration <= 0 || from === to) {
      this.set(to);
      then?.({ finished: true });
      return;
    }
    const running: Running = {
      from,
      to,
      pace,
      started: performance.now(),
      moving: holdMoving(),
      then,
    };
    this.#running = running;
    for (const bound of this.#bound) this.#animate(bound, running);
    this.#done = setTimeout(() => this.#finish(running), pace.duration);
  }

  /** Moves `element` with the value as `look` says, until what it gives is called. */
  bind(element: MovedElement, look: MovedLook): () => void {
    const bound: Bound = { element, look, animation: null };
    this.#bound.add(bound);
    write(element, styleAt(look, this.value));
    if (this.#running) this.#animate(bound, this.#running);
    return () => {
      bound.animation?.cancel();
      this.#bound.delete(bound);
    };
  }

  #animate(bound: Bound, running: Running) {
    bound.animation?.cancel();
    const share = this.#shareGone(running);
    bound.animation = bound.element.animate(keyframesOf(bound.look, running, share), {
      duration: running.pace.duration * (1 - share),
      fill: "forwards",
    });
  }

  #finish(running: Running) {
    if (this.#running !== running) return;
    this.#end();
    this.#value = running.to;
    for (const bound of this.#bound) {
      write(bound.element, styleAt(bound.look, running.to));
      bound.animation?.cancel();
      bound.animation = null;
    }
    running.then?.({ finished: true });
  }

  #end() {
    this.#running?.moving();
    if (this.#done) clearTimeout(this.#done);
    this.#done = null;
    this.#running = null;
  }

  #shareGone(running: Running): number {
    return Math.min(1, (performance.now() - running.started) / running.pace.duration);
  }
}

function write(element: MovedElement, style: MovedStyle) {
  if (style.transform !== undefined) element.style.transform = style.transform;
  if (style.opacity !== undefined) element.style.opacity = style.opacity;
}
