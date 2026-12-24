import { movesAreInstant } from "../design/reduced-motion";
import { paces } from "../design/tokens";

const glides = `transform ${paces.row.duration}ms cubic-bezier(${paces.row.curve.join()})`;

/** Rows of a list while one of them is `held`, which follows the finger over the others as they glide
 *  to make room for it. */
export class MakingRoom {
  readonly #rows: ReadonlyMap<string, HTMLElement>;

  constructor(rows: ReadonlyMap<string, HTMLElement>, held: string) {
    this.#rows = rows;
    for (const [id, row] of rows) {
      row.style.position = "relative";
      row.style.zIndex = id === held ? "1" : "0";
      row.style.transition = id === held || movesAreInstant() ? "none" : glides;
    }
  }

  /** Puts a row so many points below its own place. */
  put(id: string, by: number) {
    const row = this.#rows.get(id);
    if (row) row.style.transform = `translateY(${by}px)`;
  }

  /** How far down the screen each row is seen now, in the `list` they're all in. */
  tops(_list: HTMLElement): Map<string, number> {
    return new Map([...this.#rows].map(([id, row]) => [id, row.getBoundingClientRect().top]));
  }

  /** Stops the glides, and leaves the rows where they are. */
  stop() {
    for (const row of this.#rows.values()) {
      row.style.position = "";
      row.style.zIndex = "";
      row.style.transition = "";
    }
  }
}
