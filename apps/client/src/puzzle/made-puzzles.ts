import {
  addDays,
  makePuzzleOf,
  type Puzzle,
  puzzleKindOf,
  readPuzzle,
  writePuzzle,
} from "@foyer/shared";
import { isMoving } from "../design/stillness";
import { whenUntouched } from "../design/untouched";
import type { Kept } from "../frame/browser";
import { Store } from "../frame/store";

const ahead = [0, 1, 2, 3, 4, 5, 6, 7];
const sliceMilliseconds = 8;

/** The puzzles this device has made. It makes those of today and the next seven days a little at a
 *  time while nobody touches it, so that each is there the moment someone opens it. */
export class MadePuzzles {
  readonly byDay: Store<ReadonlyMap<string, Puzzle>>;
  readonly #kept: Kept<Record<string, string>>;
  #today = "";
  #wanted: string | null = null;
  #making: { day: string; work: Generator<void, Puzzle> } | null = null;
  #drop: (() => void) | null = null;

  constructor(kept: Kept<Record<string, string>>) {
    this.#kept = kept;
    const read = Object.entries(kept.read() ?? {}).flatMap(([day, written]): [string, Puzzle][] => {
      const puzzle = readPuzzleOf(day, written);
      return puzzle ? [[day, puzzle]] : [];
    });
    this.byDay = new Store<ReadonlyMap<string, Puzzle>>(new Map(read));
  }

  /** Makes the puzzles of `today` and the days after it, and lets go of those before. */
  makeFrom(today: string) {
    if (today === this.#today) return;
    this.#today = today;
    const left = [...this.byDay.get()].filter(([day]) => day >= today || day === this.#wanted);
    this.byDay.set(new Map(left));
    this.#goOn();
  }

  /** Makes the puzzle of a day before the others, without waiting for the device to be left alone,
   *  until what it gives is called. */
  want(day: string): () => void {
    this.#wanted = day;
    this.#goOn();
    return () => {
      if (this.#wanted === day) this.#wanted = null;
    };
  }

  /** Stops making them. */
  stop() {
    this.#drop?.();
    this.#drop = null;
    this.#today = "";
  }

  #goOn() {
    this.#drop?.();
    this.#drop = null;
    const day = this.#next();
    if (day === null) return;
    if (this.#making?.day !== day) this.#making = { day, work: makePuzzleOf(day) };
    if (day === this.#wanted) this.#soon();
    else this.#drop = whenUntouched(this.#slice);
  }

  #next(): string | null {
    const made = this.byDay.get();
    const days = this.#today ? ahead.map((after) => addDays(this.#today, after)) : [];
    const all = this.#wanted === null ? days : [this.#wanted, ...days];
    return all.find((day) => !made.has(day)) ?? null;
  }

  #soon() {
    const timer = setTimeout(this.#slice);
    this.#drop = () => clearTimeout(timer);
  }

  #slice = () => {
    const { day, work } = this.#making ?? {};
    if (!day || !work) return;
    const until = performance.now() + sliceMilliseconds;
    while (performance.now() < until) {
      const step = work.next();
      if (!step.done) continue;
      this.#making = null;
      this.#keep(day, step.value);
      this.#goOn();
      return;
    }
    if (day !== this.#wanted && isMoving()) this.#goOn();
    else this.#soon();
  };

  #keep(day: string, puzzle: Puzzle) {
    const made = new Map(this.byDay.get()).set(day, puzzle);
    this.byDay.set(made);
    this.#kept.write(Object.fromEntries([...made].map(([of, each]) => [of, writePuzzle(each)])));
  }
}

/** The puzzle kept for a day, or null when it can't be read or isn't as that day's should be. */
function readPuzzleOf(day: string, written: unknown): Puzzle | null {
  try {
    const puzzle = readPuzzle(String(written));
    const { size, twist } = puzzleKindOf(day);
    const isWhole = puzzle.squares.length === size * size && puzzle.edge.length === size * 4;
    return isWhole && (puzzle.twist?.is ?? null) === twist ? puzzle : null;
  } catch {
    return null;
  }
}
