import { Motion } from "../design/motion";
import { paces } from "../design/tokens";

const farthest = 10_000;
const down = { translateY: { at: [-farthest, farthest], is: [-farthest, farthest] } };

type Gliding = { motion: Motion; to: number; release: () => void };

/** Rows of a list while one of them is `held`, which follows the finger over the others as they glide
 *  to make room for it. */
export class MakingRoom {
  readonly #rows: ReadonlyMap<string, HTMLElement>;
  readonly #held: string;
  readonly #gliding = new Map<string, Gliding>();
  #heldBy = 0;

  constructor(rows: ReadonlyMap<string, HTMLElement>, held: string) {
    this.#rows = rows;
    this.#held = held;
    for (const [id, row] of rows) {
      row.style.zIndex = id === held ? "1" : "0";
      if (id === held) continue;
      const motion = new Motion(0);
      this.#gliding.set(id, { motion, to: 0, release: motion.bind(row, down) });
    }
  }

  /** Puts a row so many points below its own place. */
  put(id: string, by: number) {
    const row = this.#rows.get(id);
    if (row && id === this.#held) {
      this.#heldBy = by;
      row.style.transform = `translateY(${by}px)`;
    }
    const gliding = this.#gliding.get(id);
    if (!gliding || gliding.to === by) return;
    gliding.to = by;
    gliding.motion.to(by, paces.row);
  }

  /** How far down the screen each row is seen now, in the `list` they're all in. */
  tops(list: HTMLElement): Map<string, number> {
    const { top } = list.getBoundingClientRect();
    return new Map(
      [...this.#rows].map(([id, row]) => {
        const by = this.#gliding.get(id)?.motion.value ?? this.#heldBy;
        return [id, top + row.offsetTop + by];
      }),
    );
  }

  /** Stops the glides, and leaves the rows where they are. */
  stop() {
    for (const [id, { motion, to, release }] of this.#gliding) {
      motion.set(to);
      release();
      const row = this.#rows.get(id);
      if (row) row.style.transform = `translateY(${to}px)`;
    }
    for (const row of this.#rows.values()) row.style.zIndex = "";
  }
}
