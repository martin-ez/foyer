import { isHeld, type Puzzle, type Slide } from "@foyer/shared";
import type { HalfwayPuzzle, Kept } from "../frame/browser";

/** The puzzle someone left halfway on this device, which goes on where it was for as long as its day
 *  lasts. Nothing else hears of it. */
export class Halfway {
  readonly #kept: Kept<HalfwayPuzzle>;

  constructor(kept: Kept<HalfwayPuzzle>) {
    this.#kept = kept;
  }

  /** The slides that a member has made of the puzzle of a day. */
  slidesOf(puzzle: Puzzle, day: string, memberId: string): readonly Slide[] {
    const kept = this.#kept.read();
    if (kept?.day !== day || kept.memberId !== memberId || !Array.isArray(kept.slides)) return [];
    return kept.slides.every((slide, before) => canBeMade(puzzle, before, slide))
      ? kept.slides
      : [];
  }

  /** Keeps the slides that a member has made of the puzzle of a day, in place of any others. */
  keep(day: string, memberId: string, slides: readonly Slide[]) {
    this.#kept.write(slides.length > 0 ? { memberId, day, slides } : null);
  }

  /** Lets go of a puzzle of a day before `today`. */
  goOnTo(today: string) {
    const kept = this.#kept.read();
    if (kept && kept.day !== today) this.forget();
  }

  /** Forgets it, as when someone signs out. */
  forget() {
    this.#kept.write(null);
  }
}

function canBeMade(puzzle: Puzzle, before: number, slide: Partial<Slide> | null): boolean {
  const { axis, line, by } = slide ?? {};
  if (axis !== "row" && axis !== "column") return false;
  if (!isWithin(line, 0, puzzle.size) || !isWithin(by, 1, puzzle.size)) return false;
  return !isHeld(puzzle, before, axis, line as number);
}

function isWithin(value: unknown, least: number, end: number): boolean {
  return Number.isInteger(value) && (value as number) >= least && (value as number) < end;
}
