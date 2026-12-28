import {
  areAllNew,
  type Handed,
  type HandMeDowns,
  handOn,
  type LetterOf,
  nothingHanded,
  takeHome,
} from "@foyer/shared";
import { Motion } from "../../design/motion";
import { Store } from "../../frame/store";
import type { GoesTo, Point } from "./words-layout";

/** What a board shows: what its arrows carry, as it would be if the letter that's held were let go
 *  of, and which letter moved last, which lies over the others. */
export type OnWords = { handed: Handed; held: LetterOf | null; last: LetterOf | null };

/** Where the middle of a letter is on the board, as it moves there. */
export type LetterMotion = { x: Motion; y: Motion };

/** The board of a puzzle, whose letters move from word to word: they follow a finger, and then go to
 *  their places. */
export class LetterBoard {
  readonly puzzle: HandMeDowns;
  readonly shown: Store<OnWords>;
  readonly #motions = new Map<number, LetterMotion>();
  #before: Handed;

  constructor(puzzle: HandMeDowns, handed: Handed = nothingHanded(puzzle)) {
    this.puzzle = puzzle;
    this.#before = handed;
    this.shown = new Store<OnWords>({ handed, held: null, last: null });
  }

  /** What the arrows carry, but for what a finger still holds. */
  get handed(): Handed {
    const { handed, held } = this.shown.get();
    return held ? this.#before : handed;
  }

  /** Whether every word is a new one. */
  get isSolved(): boolean {
    return areAllNew(this.puzzle, this.handed);
  }

  /** Where a letter is, which only what draws the board and a finger that holds the letter move. */
  motionOf(letter: LetterOf): LetterMotion {
    const key = keyOf(letter);
    const known = this.#motions.get(key) ?? { x: new Motion(0), y: new Motion(0) };
    this.#motions.set(key, known);
    return known;
  }

  /** Shows what the arrows carry, once `last` moved when it's given. */
  show(handed: Handed, last: LetterOf | null = this.shown.get().last) {
    this.shown.set({ handed, held: null, last });
  }

  /** Takes hold of a letter. */
  takeHold(letter: LetterOf) {
    this.#before = this.handed;
    this.shown.set({ handed: this.#before, held: letter, last: letter });
  }

  /** Puts the middle of the letter that's held at a point, and shows the board as it would be if it
   *  were let go of there: in the word it `goes` to, or in its own. */
  pull({ x, y }: Point, goes: GoesTo | null) {
    const now = this.shown.get();
    if (!now.held) return;
    const at = this.motionOf(now.held);
    at.x.set(x);
    at.y.set(y);
    const handed = goes
      ? handOn(this.puzzle, this.#before, now.held, goes.to, goes.place)
      : takeHome(this.puzzle, this.#before, now.held);
    if (!isSame(handed, now.handed)) this.shown.set({ ...now, handed });
  }

  /** Lets go of the letter that's held, which goes to its place, and gives what the arrows carried
   *  before, or null when they carry the same. */
  letGo(): Handed | null {
    const { handed, held } = this.shown.get();
    if (!held) return null;
    this.show(handed, held);
    return isSame(handed, this.#before) ? null : this.#before;
  }

  /** Lets go of the letter that's held where it was. */
  drop() {
    const { held } = this.shown.get();
    if (held) this.show(this.#before, held);
  }
}

/** A number of its own for each letter of a puzzle, in the order of its words. */
export function keyOf({ word, letter }: LetterOf): number {
  return word * most + letter;
}

/** The letter that `keyOf` gave a number. */
export function letterOf(key: number): LetterOf {
  return { word: Math.floor(key / most), letter: key % most };
}

const most = 10;

/** Whether the arrows carry the same. */
export function isSame(one: Handed, other: Handed): boolean {
  return one.every(
    (carries, index) =>
      carries?.letter === other[index]?.letter && carries?.place === other[index]?.place,
  );
}
