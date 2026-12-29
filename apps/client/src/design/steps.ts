import { Store } from "../frame/store";
import { Motion } from "./motion";
import { paces } from "./tokens";

const flick = { points: 24, speed: 0.4, within: 90 };

/** Where a finger is across the window, in points, and when, in milliseconds. */
export type FingerAt = { x: number; time: number };

type Held = {
  began: number;
  holdsFrom: number;
  from: number;
  wouldSettleOn: number;
  trail: FingerAt[];
};

/** What lies side by side and goes on by steps, such as days: a finger moves it one for one, and it
 *  settles on the step it's let go nearest to, or a flick away. Where it lies is the number of the
 *  step that's first in sight. */
export class Steps {
  /** Moves what lies side by side: its value is the step that's first, partway between two too. */
  readonly motion: Motion;
  /** The step that's first now, or once it settles. */
  readonly goal: Store<number>;
  /** Whether it's on its way between two steps, until the one it settles on is drawn. */
  readonly isOnWay = new Store(false);
  /** How wide a step is, in points. */
  wide = 1;
  readonly #most: number;
  readonly #settled: (at: number) => void;
  #drawn: number;
  #asked: number[] = [];
  #held: Held | null = null;
  #isRunning = false;

  /** `most` is how many steps one swipe goes at most, and how many a flick always does. `settled`
   *  hears of the step that's first, for it and as many on each side to be drawn. */
  constructor(at: number, { most, settled }: { most: number; settled: (at: number) => void }) {
    this.motion = new Motion(at);
    this.goal = new Store(at);
    this.#drawn = at;
    this.#most = most;
    this.#settled = settled;
  }

  /** Whether a finger holds it. */
  get isHeld(): boolean {
    return this.#held !== null;
  }

  /** Whether it moves by itself, for a finger to catch. */
  get isRunning(): boolean {
    return this.#isRunning;
  }

  /** A finger that came down at `began` takes hold of it where it is, from `x` on. */
  hold(began: FingerAt, x = began.x) {
    const from = this.motion.value;
    const wouldSettleOn = this.goal.get();
    this.#isRunning = false;
    this.motion.set(from);
    this.#held = { began: began.x, holdsFrom: x, from, wouldSettleOn, trail: [began] };
    this.isOnWay.set(true);
    this.#ask(wouldSettleOn);
  }

  /** Follows the finger that holds it, by no more than one swipe goes. */
  follow(at: FingerAt) {
    const held = this.#held;
    if (!held) return;
    held.trail = [...held.trail.filter(({ time }) => at.time - time < flick.within), at];
    const moved = this.#within((held.holdsFrom - at.x) / this.wide, 0);
    this.motion.set(this.#within(held.from + moved, held.wouldSettleOn));
  }

  /** The finger lets go of it. */
  letGo(time: number) {
    const held = this.#held;
    if (!held) return;
    const recent = held.trail.filter((at) => time - at.time < flick.within);
    const [first, last] = [recent[0], recent.at(-1)];
    const took = first && last ? last.time - first.time : 0;
    const speed = first && last && took > 0 ? (last.x - first.x) / took : 0;
    const moved = last ? last.x - held.began : 0;
    const isFlick = Math.abs(speed) > flick.speed && Math.abs(moved) > flick.points;
    if (!isFlick) return this.rest();
    const isBack = Math.sign(speed) !== Math.sign(moved);
    this.#settle(isBack ? held.wouldSettleOn : held.wouldSettleOn - Math.sign(moved) * this.#most);
  }

  /** Lets go of it without a flick, to settle on the nearest step. */
  rest() {
    if (this.#held) this.#settle(Math.round(this.motion.value));
  }

  /** Goes as far as a flick does, or as far back for -1. */
  turn(by: number) {
    this.goTo(this.goal.get() + by * this.#most);
  }

  /** Goes to a step: by itself when that's no further than one swipe goes, or else at once. */
  goTo(step: number) {
    if (!this.#isNear(step)) this.#ask(this.goal.get());
    if (this.#isNear(step)) return this.#settle(step);
    this.#held = null;
    this.#isRunning = false;
    this.motion.set(this.motion.value);
    this.#settled(step);
  }

  /** Hears which step is drawn as the first one. Unless it settled there, it's there at once. */
  drawn(at: number) {
    this.#drawn = at;
    const asked = this.#asked.lastIndexOf(at);
    this.#asked = asked < 0 ? [] : this.#asked.slice(asked + 1);
    if (asked < 0) {
      this.#held = null;
      this.#isRunning = false;
      this.motion.set(at);
      this.goal.set(at);
    }
    this.#lookIfStill();
  }

  get #shown(): number {
    return this.#asked.at(-1) ?? this.#drawn;
  }

  #isNear(step: number): boolean {
    return Math.abs(step - this.#shown) <= this.#most;
  }

  #within(value: number, around: number): number {
    return Math.max(around - this.#most, Math.min(around + this.#most, value));
  }

  #settle(step: number) {
    this.#held = null;
    this.goal.set(step);
    this.isOnWay.set(true);
    this.#isRunning = true;
    this.motion.to(step, paces.turn, () => {
      this.#isRunning = false;
      this.#ask(step);
      this.#lookIfStill();
    });
  }

  #ask(step: number) {
    if (step === this.#shown) return;
    this.#asked.push(step);
    this.#settled(step);
  }

  #lookIfStill() {
    if (this.#held || this.#isRunning || this.#shown !== this.#drawn) return;
    if (this.#drawn === this.goal.get()) this.isOnWay.set(false);
  }
}
