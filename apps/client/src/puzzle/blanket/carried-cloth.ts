import type { Drawn } from "../../design/drawn-square";
import { Motion } from "../../design/motion";
import { movesAreInstant } from "../../design/reduced-motion";
import { type Pace, paces } from "../../design/tokens";

/** How a cloth lies: on the board, held above it, or beside it, as `lifted` goes from one to the
 *  next. */
export const lies = { onBoard: -1, held: 0, beside: 1 } as const;

const sways = { most: 9, bySpeed: 0.55, follows: 0.16, slows: 0.86, still: 0.05 };

/** The one cloth that moves: it comes up from where it lies to whoever takes it, hangs from their
 *  finger and sways with it, and goes where they let go of it. Its places are those of its middle, in
 *  units of the board's drawing. */
export class CarriedCloth {
  readonly x = new Motion(0);
  readonly y = new Motion(0);
  /** From 1, where it was taken from, to 0, where it hangs. `cameFrom` says how far apart those are. */
  readonly reach = new Motion(0);
  readonly lifted = new Motion(lies.beside);
  /** How many degrees it leans. */
  readonly leans = new Motion(0);
  cameFrom: Drawn = { x: 0, y: 0 };
  #speed = 0;
  #frame: number | null = null;

  /** Takes the cloth up from `at` to hang at `hangs`. */
  take(at: Drawn, hangs: Drawn, isBeside: boolean) {
    this.#hold();
    this.cameFrom = { x: at.x - hangs.x, y: at.y - hangs.y };
    this.x.set(hangs.x);
    this.y.set(hangs.y);
    this.leans.set(0);
    this.reach.set(1);
    this.reach.to(0, paces.takeCloth);
    this.lifted.set(isBeside ? lies.beside : lies.onBoard);
    this.lifted.to(lies.held, paces.takeCloth);
  }

  /** Has it hang at another place, as a finger moves. */
  follow({ x, y }: Drawn) {
    this.#speed += x - this.x.value;
    this.x.set(x);
    this.y.set(y);
    if (this.#frame === null && !movesAreInstant()) this.#sway();
  }

  /** Moves it to hang at another place, as a key asks. */
  hover({ x, y }: Drawn) {
    this.x.to(x, paces.layCloth);
    this.y.to(y, paces.layCloth);
  }

  /** Lets it go to where it lies from now on, and calls `then` once it's there. */
  go({ x, y }: Drawn, isBeside: boolean, pace: Pace, then: () => void) {
    this.#hold();
    this.x.to(x, pace);
    this.y.to(y, pace);
    this.leans.to(0, pace);
    this.reach.to(0, pace);
    this.lifted.to(isBeside ? lies.beside : lies.onBoard, pace, then);
  }

  #sway = () => {
    const wanted = Math.max(-sways.most, Math.min(sways.most, this.#speed * sways.bySpeed));
    const leans = this.leans.value + (wanted - this.leans.value) * sways.follows;
    this.#speed *= sways.slows;
    const isStill = Math.max(Math.abs(leans), Math.abs(this.#speed)) < sways.still;
    this.leans.set(isStill ? 0 : leans);
    this.#frame = isStill ? null : requestAnimationFrame(this.#sway);
  };

  #hold() {
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
    this.#speed = 0;
  }
}
