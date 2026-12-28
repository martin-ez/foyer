import {
  type Handed,
  type HandMeDowns,
  handMeDownsKindOf,
  handMeDownsOf,
  handOn,
  isHanded,
  isNewWord,
  type LetterOf,
  lettersOn,
  nothingHanded,
  readWord,
  wordBoard,
} from "@foyer/shared";
import * as en from "@foyer/shared/words/en";
import * as es from "@foyer/shared/words/es";
import { expect, type Locator, type Page } from "@playwright/test";
import { fingerOn, middleOf, type Point, untilNothingMoves } from "./app";

/** A letter to hand on: what it's called, which of those called so in its word it is, the word it
 *  goes to and what that reads then. Words are numbered from 0. */
export type HandsOn = { name: string; from: number; nth: number; to: number; reads: string };

/** The words of a day's Hand-me-downs. */
export function wordsOf(day: string): HandMeDowns {
  return handMeDownsOf(day, handMeDownsKindOf(day).language === "es" ? es : en);
}

/** The letters that solve the Hand-me-downs of a day, one after another, in the order of its
 *  arrows. */
export function answerOf(day: string): HandsOn[] {
  const puzzle = wordsOf(day);
  const { arrows } = wordBoard(puzzle.board);
  const solve = (handed: Handed, index: number): Handed | null => {
    const arrow = arrows[index];
    if (!arrow) return isHanded(puzzle, handed) ? handed : null;
    const isOver = (word: number) =>
      arrows.every(({ from, to }, other) => other <= index || (from !== word && to !== word));
    const { from, to } = arrow;
    for (let letter = 0; letter < (puzzle.words[from]?.length ?? 0); letter++) {
      for (let place = 0; place <= (puzzle.words[to]?.length ?? 0) + 1; place++) {
        const next = handed.with(index, { letter, place });
        const fits = [from, to].every((word) => !isOver(word) || isNewWord(puzzle, next, word));
        const solved = fits ? solve(next, index + 1) : null;
        if (solved) return solved;
      }
    }
    return null;
  };
  const solved = solve(nothingHanded(puzzle), 0);
  if (!solved) throw new Error(`The words of ${day} have no answer`);
  let now = nothingHanded(puzzle);
  return arrows.map(({ from, to }, index) => {
    const letter = { word: from, letter: solved[index]?.letter ?? 0 };
    const place = placeNow(lettersOn(puzzle, solved)[to], lettersOn(puzzle, now)[to], letter);
    const name = puzzle.words[from]?.[letter.letter] ?? "";
    const nth = (lettersOn(puzzle, now)[from] ?? []).filter(
      (one) =>
        one.word === from &&
        one.letter < letter.letter &&
        puzzle.words[from]?.[one.letter] === name,
    ).length;
    now = handOn(puzzle, now, letter, to, place);
    return { name: name.toUpperCase(), from, nth, to, reads: readWord(puzzle, now, to) };
  });
}

function placeNow(solved: LetterOf[] = [], now: LetterOf[] = [], letter: LetterOf): number {
  const isSame = (one: LetterOf) => (other: LetterOf) =>
    one.word === other.word && one.letter === other.letter;
  const before = solved.slice(0, solved.findIndex(isSame(letter)));
  return 1 + Math.max(-1, ...before.map((one) => now.findIndex(isSame(one))));
}

/** The words that someone plays with. */
export function wordsOn(page: Page): Locator {
  return page.getByRole("group", { name: /^Hand-me-downs\. / });
}

/** Hands a letter on with a finger, which carries it along its new word until that reads as it
 *  should. */
export async function handWithFinger(page: Page, hands: HandsOn) {
  const { down, moveTo, slideTo, up } = await fingerOn(page);
  await carry(page, hands, {
    press: ({ x, y }) => down(x, y),
    move: ({ x, y }) => moveTo(x, y),
    glide: ({ x, y }) => slideTo(x, y),
  });
  await up();
  await untilNothingMoves(page);
}

/** Hands a letter on with the mouse, in the same way. */
export async function handWithMouse(page: Page, hands: HandsOn) {
  await carryWithMouse(page, hands);
  await page.mouse.up();
  await untilNothingMoves(page);
}

/** Where a letter is, and where it's let go of to be handed on, found by carrying it there and back
 *  home. */
export async function wayOf(page: Page, hands: HandsOn): Promise<{ from: Point; to: Point }> {
  const from = await middleOf(letterOn(page, hands));
  const to = await carryWithMouse(page, hands);
  await page.mouse.move(from.x, from.y, { steps: 10 });
  await page.mouse.up();
  await untilNothingMoves(page);
  return { from, to };
}

/** Hands a letter on with the keys, on a board where each word has one arrow at most, and moves it to
 *  its place. */
export async function handWithKeys(page: Page, hands: HandsOn) {
  const { to, reads } = hands;
  await letterOn(page, hands).focus();
  await page.keyboard.press("Enter");
  const word = wordOn(page, to);
  for (const key of ["ArrowLeft", "ArrowRight"]) {
    for (let step = 0; step < longest; step++) {
      if (readsOf(await word.textContent()) === reads) return;
      await page.keyboard.press(key);
    }
  }
  await expect(word).toContainText(`: ${reads},`);
}

type Carries = Record<"press" | "move" | "glide", (at: Point) => Promise<unknown>>;

const longest = 9;
const alongBy = 8;

function carryWithMouse(page: Page, hands: HandsOn): Promise<Point> {
  const { mouse } = page;
  const move = ({ x, y }: Point) => mouse.move(x, y);
  return carry(page, hands, {
    press: async (at) => {
      await move(at);
      await mouse.down();
    },
    move,
    glide: ({ x, y }) => mouse.move(x, y, { steps: 10 }),
  });
}

async function carry(page: Page, hands: HandsOn, { press, move, glide }: Carries): Promise<Point> {
  const { to, reads } = hands;
  const from = letterOn(page, hands);
  const word = wordOn(page, to);
  const [own, board, start] = [
    await from.boundingBox(),
    await wordsOn(page).boundingBox(),
    await word.boundingBox(),
  ];
  if (!own || !board || !start) throw new Error("The board isn't in sight");
  await press(await middleOf(from));
  const y = start.y + own.height / 2;
  await glide({ x: start.x, y });
  for (let x = start.x; x < board.x + board.width; x += alongBy) {
    await move({ x, y });
    if (readsOf(await word.textContent()) === reads) return { x, y };
  }
  throw new Error(`Word ${to + 1} never read ${reads}`);
}

/** A letter in the word it's from. */
export function letterOn(page: Page, { name, from, nth }: HandsOn): Locator {
  const said = `${name}, in word ${from + 1}`;
  return wordsOn(page).getByRole("button", { name: said, exact: true }).nth(nth);
}

/** What screen readers say of a word, from 0. */
export function wordOn(page: Page, word: number): Locator {
  return wordsOn(page).getByText(new RegExp(`^Word ${word + 1}: `));
}

function readsOf(said: string | null): string | undefined {
  return said?.split(": ")[1]?.split(",")[0];
}
