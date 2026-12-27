import { Motion } from "./motion";
import type { Track } from "./moved-look";
import { curves, type Pace, watercolour } from "./tokens";

const { runsIn, fadesFrom, startsAt } = watercolour.habit.wash;

/** How much of the paint has run in, and how opaque it is, by its motion's value. */
export const paintRunIn: Track = { at: [0, 1], is: [0, 1] };
export const paintShows: Track = { at: [0, 1, 2], is: [startsAt, 1, 0] };

/** Paint that runs in, stays for a while and fades again, as its `motion` goes from 0 to 1 and on to
 *  2. While it stays, the page counts as still. With reduced motion it's there at once, and stays and
 *  fades as it would otherwise. */
export class RunningPaint {
  readonly motion = new Motion(0);
  #staying: ReturnType<typeof setTimeout> | null = null;

  /** Runs the paint in, in place of any that was still there, so that all of it takes as long as
   *  `pace` says, then calls `gone`. */
  run({ duration, curve }: Pace, gone: () => void) {
    this.stop();
    this.motion.to(1, { duration: duration * runsIn, curve });
    this.#staying = setTimeout(() => {
      const fades = { duration: duration * (1 - fadesFrom), curve: curves.fade };
      this.motion.fade(2, fades, gone);
    }, duration * fadesFrom);
  }

  /** Takes the paint away at once, without calling `gone`. */
  stop() {
    if (this.#staying) clearTimeout(this.#staying);
    this.#staying = null;
    this.motion.set(0);
  }
}
