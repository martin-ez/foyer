import {
  type Axis,
  comesFrom,
  isHeld,
  linesWith,
  type Puzzle,
  type Slide,
  squaresAfter,
  type UntangledYarn,
  withSlide,
} from "@foyer/shared";
import { Motion } from "../../design/motion";
import { type Pace, paces } from "../../design/tokens";
import { Store } from "../../frame/store";

/** Rows or columns off their places: those that slide together, the squares of the whole board before
 *  they did, and how many squares away the place nearest to them is, to the right or down. */
export type Moving = {
  axis: Axis;
  lines: readonly number[];
  before: string;
  by: number;
  isHeld: boolean;
};

/** What a board shows: its squares, as they'd be if what's moving went to its nearest place, the
 *  slides made so far, and how many of them there are. */
export type OnBoard = {
  squares: string;
  slides: readonly Slide[];
  count: number;
  moving: Moving | null;
};

const resists = { by: 8, most: 0.07 };

/** The board of a puzzle, whose rows and columns slide: they follow a finger, and then settle on
 *  their nearest place. */
export class SlidingBoard {
  readonly puzzle: Puzzle;
  readonly shown: Store<OnBoard>;
  /** How many squares away from their places those that move are. */
  readonly offset = new Motion(0);

  constructor(puzzle: Puzzle, slides: readonly Slide[] = []) {
    this.puzzle = puzzle;
    this.shown = new Store<OnBoard>({ ...this.#after(slides), moving: null });
  }

  /** The board of a puzzle as someone solved it. */
  static solved(puzzle: Puzzle, { squares, slides }: UntangledYarn): SlidingBoard {
    const board = new SlidingBoard(puzzle);
    board.shown.set({ squares, slides: [], count: slides, moving: null });
    return board;
  }

  /** How what's let go of settles, as fast as the cat walks with it. */
  get pace(): Pace {
    return this.puzzle.twist?.is === "cat" ? paces.catWalk : paces.slide;
  }

  /** Takes hold of a row or a column, with any other that slides with it. */
  takeHold(axis: Axis, line: number) {
    this.land();
    const now = this.shown.get();
    const moving = {
      axis,
      lines: linesWith(this.puzzle, axis, line),
      before: now.squares,
      by: 0,
      isHeld: isHeld(this.puzzle, now.count, axis, line),
    };
    this.offset.set(0);
    this.shown.set({ ...now, moving });
  }

  /** Puts what's held `by` squares from where it was. What the pin or the cat holds gives way only a
   *  little. */
  pull(by: number) {
    const now = this.shown.get();
    const { moving } = now;
    if (!moving) return;
    if (moving.isHeld) {
      this.offset.set(within(by / resists.by, resists.most));
      return;
    }
    const kept = within(by, this.puzzle.size - 0.01);
    this.offset.set(kept);
    const nearest = Math.round(kept);
    if (nearest === moving.by) return;
    const squares = this.#slid(moving, nearest);
    this.shown.set({ ...now, squares, moving: { ...moving, by: nearest } });
  }

  /** Lets go of what's held, which settles on its nearest place, and says whether that's a slide. All
   *  the way round isn't, as it changes nothing. */
  letGo(): boolean {
    const { moving, slides } = this.shown.get();
    if (!moving) return false;
    const { by } = moving;
    const isSlide = by % this.puzzle.size !== 0;
    if (isSlide) this.#settle(moving, by, this.#withSlide(moving, by));
    else this.#settle(moving, by, slides, paces.slide);
    return isSlide;
  }

  /** Lets go of what's held where it was. */
  drop() {
    const { moving, slides } = this.shown.get();
    if (moving) this.#settle(moving, 0, slides, paces.slide);
  }

  /** Slides a row or a column `by` squares at `pace`, unless it's held still, which it says. */
  slide(axis: Axis, line: number, by: number, pace?: Pace): boolean {
    this.takeHold(axis, line);
    const { moving } = this.shown.get();
    if (!moving || moving.isHeld) {
      this.#rest();
      return false;
    }
    this.#settle(moving, by, this.#withSlide(moving, by), pace);
    return true;
  }

  /** Takes the last slide back, the shorter way. */
  undo() {
    this.land();
    const { squares, slides } = this.shown.get();
    const last = slides.at(-1);
    if (!last) return;
    const { size } = this.puzzle;
    const lines = linesWith(this.puzzle, last.axis, last.line);
    const moving = { axis: last.axis, lines, before: squares, by: 0, isHeld: false };
    const by = size - last.by < last.by ? size - last.by : -last.by;
    this.offset.set(0);
    this.#settle(moving, by, slides.slice(0, -1));
  }

  /** Puts everything back as it was before the first slide, at once. */
  startOver() {
    this.offset.set(0);
    this.shown.set({ ...this.#after([]), moving: null });
  }

  /** Nudges a row or a column that's held still to one side and the other, and back. */
  nudge(axis: Axis, line: number, then: () => void) {
    this.takeHold(axis, line);
    const { offset } = this;
    offset.to(resists.most, paces.nudge, () =>
      offset.to(-resists.most, paces.nudge, () =>
        offset.to(0, paces.nudge, () => {
          this.#rest();
          then();
        }),
      ),
    );
  }

  /** Has what's on its way be there at once. */
  land() {
    const { moving } = this.shown.get();
    if (!moving) return;
    this.offset.set(moving.by);
    this.#rest();
  }

  #settle(moving: Moving, by: number, slides: readonly Slide[], pace = this.pace) {
    const squares = this.#slid(moving, by);
    this.shown.set({ squares, slides, count: slides.length, moving: { ...moving, by } });
    this.offset.to(by, pace, this.#rest);
  }

  #rest = () => {
    const now = this.shown.get();
    if (now.moving) this.shown.set({ ...now, moving: null });
  };

  #slideOf({ axis, lines: [line = 0] }: Moving, by: number): Slide {
    const { size } = this.puzzle;
    return { axis, line, by: ((by % size) + size) % size };
  }

  #withSlide(moving: Moving, by: number): Slide[] {
    return withSlide(this.puzzle, this.shown.get().slides, this.#slideOf(moving, by));
  }

  #slid(moving: Moving, by: number): string {
    const from = comesFrom(this.puzzle, this.#slideOf(moving, by));
    return from.map((square) => moving.before[square]).join("");
  }

  #after(slides: readonly Slide[]) {
    return { squares: squaresAfter(this.puzzle, slides), slides, count: slides.length };
  }
}

function within(value: number, most: number): number {
  return Math.max(-most, Math.min(most, value));
}
