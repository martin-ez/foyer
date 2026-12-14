import { Animated } from "react-native";
import { crossesLetGo, type Ends, FingerSpeed, pastTheEnds, restAfterLetGo } from "./letting-go";
import { feel, letGo, moveAt } from "./motion";
import { holdMoving } from "./stillness";
import type { LetGoPoint, Pace } from "./tokens";

/** How paper dragged along one line lies and comes to rest. */
export type PaperDragOptions = {
  /** The places it can lie, in the drag's own units, such as 0 and 1. */
  rests: () => readonly number[];
  /** Where it's let go, and how fast a flick is. */
  letGoAt: LetGoPoint;
  /** Whether a drag past its first or last rest `stop`s there, or `slow`s down past it: at both
   *  ends, or at each as it says. */
  ends?: Ends;
  /** Whether a phone clicks as a drag crosses its let-go point, either way. */
  felt?: boolean;
  /** Whether a flick carries it on past several rests, as along a row, rather than to the next. */
  carries?: boolean;
  /** How many points on the screen one of its units spans, to tell when a move Foyer makes on its
   *  own has come to rest. A drag gives its own when it's held. */
  pointsPerUnit?: number;
  /** Hears that it came to rest at `rest` after a move. */
  onRest?: (rest: number) => void;
};

type Held = {
  from: number;
  at: number;
  last: number;
  moved: number;
  pointsPerUnit: number;
  speed: FingerSpeed;
};

function pointsOf(pointsPerUnit: number | ((at: number) => number), at: number): number {
  return (typeof pointsPerUnit === "number" ? pointsPerUnit : pointsPerUnit(at)) || 1;
}

/** Paper a finger drags along one line: exactly with the finger, then on at its speed once let go,
 *  to the rest its let-go point gives, and stopped where it is by a touch, the page held as moving
 *  while it moves on its own. `value` is where it lies, in its own units, such as a page's turn. */
export class PaperDrag {
  readonly value: Animated.Value;
  #options: PaperDragOptions;
  #from: number;
  #heading: number | null = null;
  #moving: Animated.CompositeAnimation | null = null;
  #held: Held | null = null;

  constructor(at: number, options: PaperDragOptions, from = at) {
    this.value = new Animated.Value(at);
    this.#options = options;
    this.#from = from;
  }

  /** Changes how it lies and comes to rest from now on. */
  set options(options: PaperDragOptions) {
    this.#options = options;
  }

  /** Whether it's moving on its own, and a touch would catch it. */
  get moving(): boolean {
    return this.#heading !== null;
  }

  /** Whether a finger holds it. */
  get held(): boolean {
    return this.#held !== null;
  }

  /** Where it lies under the finger holding it, or null while no finger does. */
  get heldAt(): number | null {
    return this.#held?.last ?? null;
  }

  /** The rest it's moving to, while it moves on its own. */
  get heading(): number | null {
    return this.#heading;
  }

  /** The rest it lies at, or that it was moving away from or held from. */
  get from(): number {
    return this.#held?.from ?? this.#from;
  }

  /** Takes hold of it where it is, stopping it if it moves, and lays it under a finger that touched
   *  at `since` and moved `moved` points by `time`, in milliseconds. A unit spans `pointsPerUnit`
   *  points of the finger's way, negative the other way. Gives where it was held. */
  hold(
    pointsPerUnit: number | ((at: number) => number),
    moved: number,
    time: number,
    since = time,
  ): number {
    const at = this.#stop();
    const speed = new FingerSpeed();
    if (time > since) {
      speed.start(0, since);
      speed.move(moved, time);
    } else {
      speed.start(moved, time);
    }
    const points = pointsOf(pointsPerUnit, at);
    this.#held = { from: this.#from, at, last: at, moved: 0, pointsPerUnit: points, speed };
    this.#lay(moved);
    return at;
  }

  /** Measures the drag again while held, where one of its units spans `pointsPerUnit` points along
   *  the finger's way from where it was held, or as many as it gives for there, and lays it under
   *  the finger. */
  regrip(pointsPerUnit: number | ((at: number) => number)): void {
    const held = this.#held;
    if (!held) return;
    held.pointsPerUnit = pointsOf(pointsPerUnit, held.at);
    this.#lay(held.moved);
  }

  /** Moves it with the finger, `points` along its way since it touched, at `time`. */
  follow(points: number, time: number): void {
    this.#held?.speed.move(points, time);
    this.#lay(points);
  }

  /** How fast the finger holding it moves at `time`, in its units a millisecond: nothing while no
   *  finger holds it, or once the finger has rested. */
  fingerSpeed(time: number): number {
    const held = this.#held;
    return held ? held.speed.at(time) / held.pointsPerUnit : 0;
  }

  /** Lets go of it at `time`, at the finger's speed: it goes on to the rest its let-go point gives,
   *  which this gives at once. */
  letGo(time: number): number {
    const held = this.#held;
    if (!held) return this.#heading ?? this.#from;
    this.#held = null;
    const { pointsPerUnit } = held;
    const speed = held.speed.at(time) / pointsPerUnit;
    const { rests, letGoAt, carries } = this.#options;
    const flick = letGoAt.flick / Math.abs(pointsPerUnit);
    const rest = restAfterLetGo(
      rests(),
      held.from,
      held.last,
      speed,
      { ...letGoAt, flick },
      carries,
    );
    this.#start(rest, letGo(this.value, rest, speed * 1000, false, pointsPerUnit));
    return rest;
  }

  /** Moves it to `rest` on its own, as a tap or a button does: at `pace`, or on the let-go spring
   *  from where it lies without one. */
  moveTo(rest: number, pace?: Pace): void {
    this.#held = null;
    this.#start(
      rest,
      pace
        ? moveAt(this.value, rest, pace, false)
        : letGo(this.value, rest, 0, false, this.#options.pointsPerUnit),
    );
  }

  /** Lays it at `rest` at once. */
  restAt(rest: number): void {
    this.#stop();
    this.#held = null;
    this.#from = rest;
    this.value.setValue(rest);
  }

  #lay(points: number): void {
    const held = this.#held;
    if (!held) return;
    const { rests, ends = "stop", felt, letGoAt } = this.#options;
    const shown = rests();
    const at = pastTheEnds(shown, held.at + points / held.pointsPerUnit, ends);
    if (felt && crossesLetGo(shown, held.from, held.last, at, letGoAt)) feel("cross");
    held.last = at;
    held.moved = points;
    this.value.setValue(at);
  }

  #start(rest: number, animation: Animated.CompositeAnimation): void {
    this.#stop();
    this.#heading = rest;
    this.#moving = animation;
    const stillAgain = holdMoving();
    animation.start(({ finished }) => {
      stillAgain();
      if (!finished || this.#moving !== animation) return;
      this.#moving = null;
      this.#heading = null;
      this.#from = rest;
      this.#options.onRest?.(rest);
    });
  }

  #stop(): number {
    const moving = this.#moving;
    this.#moving = null;
    this.#heading = null;
    moving?.stop();
    let at = 0;
    this.value.stopAnimation((value) => {
      at = value;
    });
    return at;
  }
}
