import { create } from "@bufbuild/protobuf";
import {
  type Handed,
  type HandMeDowns,
  handedDown,
  handOn,
  type LetterOf,
  moveAlong,
  nothingHanded,
  takeHome,
  wordBoard,
} from "@foyer/shared";
import { HandMeDownsSolvedSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { letterWaits, paces } from "../../design/tokens";
import { Store } from "../../frame/store";
import type { Play, ToldOfPlay } from "../game";
import { movedWords, wentBackWords } from "./board-words";
import { isSame, LetterBoard } from "./letter-board";
import type { GoesTo } from "./words-layout";

/** A puzzle someone plays: the letters they hand on, move and take home, until it's solved. */
export class HandMeDownsPlay implements Play {
  readonly board: LetterBoard;
  readonly hasBegun: Store<boolean>;
  /** How long the last letter takes to land, and its word to be read, in milliseconds. */
  readonly settlesIn = paces.letter.duration + letterWaits.read;
  readonly #told: ToldOfPlay<Handed>;
  #past: Handed[];
  #isOver = false;

  constructor(puzzle: HandMeDowns, left: Handed | null, told: ToldOfPlay<Handed>) {
    this.board = new LetterBoard(puzzle, left ?? undefined);
    this.#past = left ? pastOf(puzzle, left) : [];
    this.hasBegun = new Store(this.#past.length > 0);
    this.#told = told;
  }

  /** Whether it's solved, so that no letter moves any more. */
  get isOver(): boolean {
    return this.#isOver;
  }

  /** Hands a letter on to another word, or takes it home when that's `null`. */
  hand(letter: LetterOf, goes: GoesTo | null) {
    const { puzzle, handed } = this.board;
    this.#go(
      letter,
      goes ? handOn(puzzle, handed, letter, goes.to, goes.place) : takeHome(puzzle, handed, letter),
    );
  }

  /** Moves a letter that was handed on one place along its new word, to the right or, when `by` is
   *  -1, to the left. */
  moveAlong(letter: LetterOf, by: 1 | -1) {
    const { puzzle, handed } = this.board;
    this.#go(letter, moveAlong(puzzle, handed, letter, by));
  }

  /** Goes on from a letter that a finger let go of, given what the arrows carried `before`. */
  moved(letter: LetterOf, before: Handed) {
    const { board } = this;
    this.#past.push(before);
    this.#keep();
    if (board.isSolved) return this.#end();
    this.#told.say(movedWords(board.puzzle, before, board.handed, letter));
  }

  /** Takes the last move back. */
  undo() {
    const last = this.#isOver ? undefined : this.#past.pop();
    if (last) this.#goBack("Undone", last);
  }

  /** Has every letter back in its own word. */
  startOver() {
    if (this.#isOver) return;
    this.#past = [];
    this.#goBack("Started over", nothingHanded(this.board.puzzle));
  }

  /** Ends the game if what it began with had solved the puzzle already. */
  look() {
    if (!this.#isOver && this.board.isSolved) this.#end();
  }

  #go(letter: LetterOf, handed: Handed) {
    const before = this.board.handed;
    if (this.#isOver || isSame(handed, before)) return;
    this.board.show(handed, letter);
    this.moved(letter, before);
  }

  #goBack(did: string, to: Handed) {
    const { puzzle, handed } = this.board;
    this.board.show(to);
    this.#keep();
    this.#told.say(wentBackWords(did, puzzle, handed, to));
  }

  #keep() {
    const { handed } = this.board;
    this.hasBegun.set(this.#past.length > 0);
    this.#told.left(handed.some((carries) => carries !== null) ? handed : null);
  }

  #end() {
    const solved = handedDown(this.board.handed);
    if (!solved) return;
    this.#isOver = true;
    this.#told.solved({ handMeDowns: create(HandMeDownsSolvedSchema, solved) });
  }
}

function pastOf(puzzle: HandMeDowns, left: Handed): Handed[] {
  const past: Handed[] = [];
  let now = left;
  for (const [index, { from }] of [...wordBoard(puzzle.board).arrows.entries()].toReversed()) {
    const carries = left[index];
    if (!carries) continue;
    now = takeHome(puzzle, now, { word: from, letter: carries.letter });
    past.unshift(now);
  }
  return past;
}
