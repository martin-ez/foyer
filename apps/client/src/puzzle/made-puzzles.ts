import { addDays } from "@foyer/shared";
import { isMoving } from "../design/stillness";
import { whenUntouched } from "../design/untouched";
import type { Kept } from "../frame/browser";
import { Store } from "../frame/store";
import type { Game } from "./game";

const ahead = [0, 1, 2, 3, 4, 5, 6, 7];
const sliceMilliseconds = 8;
const againMilliseconds = 10_000;

/** What a game needs for its puzzles to be made ahead. */
export type MadeAhead = Pick<Game, "id" | "makePuzzle" | "writePuzzle" | "readPuzzle">;

type OneToMake = { game: MadeAhead; day: string };

/** The puzzles this device has made. It makes those of today and the next seven days a little at a
 *  time while nobody touches it, a day of every game before the next day, so that each is there the
 *  moment someone opens it. */
export class MadePuzzles {
  /** Each puzzle, by what `madeKey` gives for its game and its day. */
  readonly made: Store<ReadonlyMap<string, unknown>>;
  readonly #kept: Kept<Record<string, string>>;
  readonly #games: readonly MadeAhead[];
  #today = "";
  #wanted: OneToMake | null = null;
  #making: { key: string; work: ReturnType<MadeAhead["makePuzzle"]> } | null = null;
  #drop: (() => void) | null = null;

  constructor(kept: Kept<Record<string, string>>, games: readonly MadeAhead[]) {
    this.#kept = kept;
    this.#games = games;
    const read = Object.entries(kept.read() ?? {}).flatMap(([key, written]) => {
      const { game, day } = this.#ofKey(key);
      const puzzle = game && readIfOfDay(game, day, written);
      return puzzle ? [[key, puzzle] as const] : [];
    });
    this.made = new Store<ReadonlyMap<string, unknown>>(new Map(read));
  }

  /** Makes the puzzles of `today` and the days after it, and lets go of those before. */
  makeFrom(today: string) {
    if (today === this.#today) return;
    this.#today = today;
    const wanted = this.#wanted && madeKey(this.#wanted.game, this.#wanted.day);
    const left = [...this.made.get()].filter(
      ([key]) => key === wanted || this.#ofKey(key).day >= today,
    );
    this.made.set(new Map(left));
    this.#goOn();
  }

  /** Makes a game's puzzle of a day before the others, without waiting for the device to be left
   *  alone, until what it gives is called. */
  want(game: MadeAhead, day: string): () => void {
    const wanted = { game, day };
    this.#wanted = wanted;
    this.#goOn();
    return () => {
      if (this.#wanted === wanted) this.#wanted = null;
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
    const next = this.#next();
    if (next === null) return;
    const key = madeKey(next.game, next.day);
    if (this.#making?.key !== key) this.#making = { key, work: next.game.makePuzzle(next.day) };
    if (next === this.#wanted) this.#soon();
    else this.#drop = whenUntouched(this.#slice);
  }

  #next(): OneToMake | null {
    const made = this.made.get();
    const days = this.#today ? ahead.map((after) => addDays(this.#today, after)) : [];
    const all = days.flatMap((day) => this.#games.map((game) => ({ game, day })));
    const first = this.#wanted ? [this.#wanted, ...all] : all;
    return first.find(({ game, day }) => !made.has(madeKey(game, day))) ?? null;
  }

  #soon() {
    const timer = setTimeout(this.#slice);
    this.#drop = () => clearTimeout(timer);
  }

  #slice = () => {
    if (!this.#making) return;
    const { key, work } = this.#making;
    const until = performance.now() + sliceMilliseconds;
    while (performance.now() < until) {
      const step = work.next();
      if (!step.done && step.value) return this.#waitFor(step.value);
      if (!step.done) continue;
      this.#making = null;
      this.#keep(key, step.value);
      this.#goOn();
      return;
    }
    const isWanted = this.#wanted && madeKey(this.#wanted.game, this.#wanted.day) === key;
    if (!isWanted && isMoving()) this.#goOn();
    else this.#soon();
  };

  #waitFor(promise: Promise<unknown>) {
    const making = this.#making;
    let isDropped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    this.#drop = () => {
      isDropped = true;
      clearTimeout(timer);
    };
    promise.then(
      () => {
        if (!isDropped) this.#goOn();
      },
      () => {
        if (this.#making === making) this.#making = null;
        if (!isDropped) timer = setTimeout(() => this.#goOn(), againMilliseconds);
      },
    );
  }

  #keep(key: string, puzzle: unknown) {
    const made = new Map(this.made.get()).set(key, puzzle);
    this.made.set(made);
    const written = [...made].flatMap(([of, each]) => {
      const { game } = this.#ofKey(of);
      return game ? [[of, game.writePuzzle(each)] as const] : [];
    });
    this.#kept.write(Object.fromEntries(written));
  }

  #ofKey(key: string): { game: MadeAhead | undefined; day: string } {
    const [id, day = ""] = key.split("/");
    return { game: this.#games.find((game) => game.id === id), day };
  }
}

/** What a game's puzzle of a day is kept by. */
export function madeKey({ id }: Pick<Game, "id">, day: string): string {
  return `${id}/${day}`;
}

function readIfOfDay(game: MadeAhead, day: string, written: unknown): unknown {
  try {
    return game.readPuzzle(String(written), day);
  } catch {
    return null;
  }
}
