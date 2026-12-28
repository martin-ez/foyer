import { isHeld, type Puzzle, puzzleKindOf, readPuzzle, type Slide } from "@foyer/shared";

/** The puzzle a device kept, or null when it's of another kind than that of its day. */
export function yarnOfDay(written: string, day: string): Puzzle | null {
  const puzzle = readPuzzle(written);
  const { size, twist } = puzzleKindOf(day);
  const isWhole = puzzle.squares.length === size * size && puzzle.edge.length === size * 4;
  return isWhole && (puzzle.twist?.is ?? null) === twist ? puzzle : null;
}

/** The slides a device kept of a puzzle left halfway, or null when they can't be made on it. */
export function fittingSlides(puzzle: Puzzle, kept: unknown): readonly Slide[] | null {
  if (!Array.isArray(kept)) return null;
  return kept.every((slide, before) => canBeMade(puzzle, before, slide)) ? kept : null;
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
