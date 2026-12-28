import { type Axis, isHeld, type Puzzle, type Slide, yarnOn } from "@foyer/shared";
import { Store } from "../../frame/store";
import type { Play, ToldOfPlay } from "../game";
import { crossedWords, slidWords } from "./board-words";
import { type OnBoard, SlidingBoard } from "./sliding-board";

/** A puzzle someone plays: what they slide, take back and start over, until it's solved. */
export class PuzzleGame implements Play {
  readonly board: SlidingBoard;
  readonly hasBegun: Store<boolean>;
  readonly #told: ToldOfPlay<readonly Slide[]>;
  #isOver = false;

  constructor(puzzle: Puzzle, slides: readonly Slide[], told: ToldOfPlay<readonly Slide[]>) {
    this.board = new SlidingBoard(puzzle, slides);
    this.hasBegun = new Store(slides.length > 0);
    this.#told = told;
  }

  /** Whether it's solved, so that nothing slides any more. */
  get isOver(): boolean {
    return this.#isOver;
  }

  /** How long a slide takes to settle, in milliseconds. */
  get settlesIn(): number {
    return this.board.pace.duration;
  }

  /** Slides a row or a column, as a key does. */
  slide(axis: Axis, line: number, by: number) {
    if (this.#isOver) return;
    if (this.board.slide(axis, line, by)) return this.slid();
    this.#told.say(`${axis === "row" ? "Row" : "Column"} ${line + 1} is held still`);
  }

  /** Goes on from a slide that a finger made. */
  slid() {
    const { puzzle, shown } = this.board;
    const now = shown.get();
    const yarn = yarnOn(puzzle, now.squares);
    this.#keep(now.slides);
    if (yarn.isSolved) return this.#end(now);
    const last = now.moving && { ...now.moving, line: now.moving.lines[0] ?? 0 };
    if (last) this.#told.say(slidWords(puzzle, onBoard(puzzle, last), yarn));
  }

  /** Whether the pin or the cat holds the row or the column. */
  isHeld(axis: Axis, line: number): boolean {
    return isHeld(this.board.puzzle, this.board.shown.get().count, axis, line);
  }

  /** Takes the last slide back. */
  undo() {
    if (this.#isOver) return;
    this.board.undo();
    this.#wentBack("Slid back");
  }

  /** Puts everything back as it was before the first slide. */
  startOver() {
    if (this.#isOver) return;
    this.board.startOver();
    this.#wentBack("Started over");
  }

  /** Ends the game if the slides it began with had solved the puzzle already. */
  look() {
    const now = this.board.shown.get();
    if (!this.#isOver && yarnOn(this.board.puzzle, now.squares).isSolved) this.#end(now);
  }

  #keep(slides: readonly Slide[]) {
    this.hasBegun.set(slides.length > 0);
    this.#told.left(slides.length > 0 ? slides : null);
  }

  #end({ squares, count }: OnBoard) {
    this.#isOver = true;
    this.#told.solved({ squares, slides: count });
  }

  #wentBack(words: string) {
    const { puzzle, shown } = this.board;
    const { slides, squares } = shown.get();
    this.#keep(slides);
    this.#told.say(`${words}. ${crossedWords(yarnOn(puzzle, squares).crossed.size)}`);
  }
}

function onBoard({ size }: Puzzle, { axis, line, by }: Slide): Slide {
  return { axis, line, by: ((by % size) + size) % size };
}
