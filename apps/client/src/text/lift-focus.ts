import type { Caret } from "./lines";

/** Keeps a finger that lifts a line from also putting the caret in it, as the iPad's text fields
 *  take the keyboard's focus once they're held long enough, or as the finger lets go: while the
 *  line is lifted, and for `afterMs` milliseconds after, its field gives the focus back. */
export class FocusKeptFromLift {
  readonly #afterMs: number;
  #lift: { lineId: string; caret: Caret | null; until: number } | null = null;

  constructor(afterMs: number) {
    this.#afterMs = afterMs;
  }

  /** Hears that a finger lifted the line `lineId` while the caret was at `caret` with the
   *  keyboard's focus, or null while the focus was in no line. */
  lifted(lineId: string, caret: Caret | null): void {
    this.#lift = { lineId, caret, until: Number.POSITIVE_INFINITY };
  }

  /** Hears that the finger let go of the line, or the system took it, at `time` in milliseconds. */
  letGo(time: number): void {
    if (this.#lift) this.#lift.until = time + this.#afterMs;
  }

  /** Where the keyboard's focus goes as the line's field takes it at `time` in milliseconds: it
   *  stays there, unless a finger has just lifted the line without the caret in it, when it goes
   *  back to where the caret was, or out of the lines, at null. */
  focused(time: number): "stays" | Caret | null {
    const lift = this.#lift;
    if (!lift || time > lift.until) {
      this.#lift = null;
      return "stays";
    }
    return lift.caret?.lineId === lift.lineId ? "stays" : lift.caret;
  }
}
