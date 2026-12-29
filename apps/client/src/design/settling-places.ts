import type { Motion, MovedElement } from "./motion";
import { type Track, trackAt } from "./moved-look";
import type { Steps } from "./steps";
import { keepStill } from "./still-screen";

type Placed<Layout> = {
  element: MovedElement;
  lies: (layout: Layout) => number;
  slides: ((path: Track | null) => void) | undefined;
  y: number | null;
  path: Track | null;
  leave: () => void;
};

/** Slides views up or down, as steps settle, to where they lie with another step first. They're
 *  drawn there once that step is. */
export class SettlingPlaces<Layout> {
  readonly #steps: Steps;
  readonly #placed = new Set<Placed<Layout>>();
  #at: number;
  #layoutAt: ((at: number) => Layout) | null = null;

  constructor(steps: Steps) {
    this.#steps = steps;
    this.#at = steps.goal.get();
  }

  /** Follows the steps until what it gives is called. */
  follow(): () => void {
    const { goal, isOnWay } = this.#steps;
    const stops = [
      goal.follow(() => this.#goTo(goal.get())),
      isOnWay.follow(() => {
        if (!isOnWay.get()) this.#leaveAll();
      }),
    ];
    return () => {
      for (const stop of stops) stop();
      this.#leaveAll();
    };
  }

  /** Slides `element` for as long as it's drawn: `lies` says how far down a layout has it. `slides`
   *  hears where it goes, as a track of the step that's first, and null once it stays. */
  add(
    element: MovedElement,
    lies: (layout: Layout) => number,
    slides?: (path: Track | null) => void,
  ): () => void {
    const placed = { element, lies, slides, y: null, path: null, leave: () => {} };
    this.#placed.add(placed);
    return () => {
      placed.leave();
      this.#placed.delete(placed);
    };
  }

  /** Hears that everything is drawn as `layoutAt` has it with step `at` first. */
  drawn(at: number, layoutAt: (at: number) => Layout) {
    this.#at = at;
    this.#layoutAt = layoutAt;
    const now = layoutAt(at);
    const isGoing = this.#steps.goal.get() !== at;
    const next = isGoing ? layoutAt(this.#steps.goal.get()) : now;
    const isStill = !isGoing && this.#motion.value === at;
    const [slid] = [...this.#placed].filter(({ path }) => path !== null);
    if (slid) keepStill(slid.element as unknown as HTMLElement);
    for (const placed of this.#placed) {
      const { y: before, path } = placed;
      const y = placed.lies(now);
      placed.y = y;
      if (isStill || (!isGoing && !path)) this.#go(placed, null);
      else if (before === null) this.#go(placed, this.#pathOf(0, placed.lies(next) - y));
      else this.#go(placed, movedBy(path ?? stays, before - y));
    }
  }

  get #motion(): Motion {
    return this.#steps.motion;
  }

  #goTo(goal: number) {
    if (!this.#layoutAt) return;
    const [now, next] = [this.#layoutAt(this.#at), this.#layoutAt(goal)];
    for (const placed of this.#placed) {
      const y = placed.lies(now);
      const from = placed.path ? trackAt(placed.path, this.#motion.value) : 0;
      placed.y = y;
      this.#go(placed, this.#pathOf(from, placed.lies(next) - y));
    }
  }

  #pathOf(from: number, to: number): Track {
    const [value, goal] = [this.#motion.value, this.#steps.goal.get()];
    if (value === goal) return { at: [goal], is: [to] };
    return value < goal
      ? { at: [value, goal], is: [from, to] }
      : { at: [goal, value], is: [to, from] };
  }

  #go(placed: Placed<Layout>, path: Track | null) {
    const goes = path?.is.some((y) => y !== 0) ? path : null;
    if (!goes && !placed.path) return;
    placed.leave();
    placed.path = goes;
    const leave = goes ? this.#motion.bind(placed.element, { translateY: goes }) : () => {};
    placed.leave = leave;
    placed.slides?.(goes);
  }

  #leaveAll() {
    for (const placed of this.#placed) this.#go(placed, null);
  }
}

const stays: Track = { at: [0], is: [0] };

function movedBy({ at, is }: Track, by: number): Track {
  return { at, is: is.map((y) => y + by) };
}
