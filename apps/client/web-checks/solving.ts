import {
  isHeld,
  linesWith,
  type Puzzle,
  puzzleOf,
  type Slide,
  squaresAfter,
  yarnOn,
} from "@foyer/shared";
import { expect, type Locator, type Page } from "@playwright/test";
import { drag, fingerOn, middleOf, type Point, untilNothingMoves } from "./app";

/** The slides that solve the puzzle of a day, no more than it needs. */
export function solutionOf(day: string): Slide[] {
  const puzzle = puzzleOf(day);
  let ways: Slide[][] = [[]];
  for (;;) {
    ways = ways.flatMap((slides) => next(puzzle, slides).map((slide) => [...slides, slide]));
    const solves = ways.find((slides) => yarnOn(puzzle, squaresAfter(puzzle, slides)).isSolved);
    if (solves) return solves;
  }
}

/** The board of the puzzle someone plays. */
export function boardOf(page: Page): Locator {
  return page.getByRole("grid", { name: /^Daily puzzle/ });
}

/** Slides a row or a column of the puzzle with a finger, the shorter way. */
export async function slideWithFinger(page: Page, slide: Slide) {
  const { from, to } = await wayOf(page, slide);
  const { down, slideTo, up } = await fingerOn(page);
  await down(from.x, from.y);
  await slideTo(to.x, to.y);
  await up();
  await untilNothingMoves(page);
}

/** Slides a row or a column of the puzzle with the mouse, the shorter way. */
export async function slideWithMouse(page: Page, slide: Slide) {
  const { from, to } = await wayOf(page, slide);
  await drag(page, from, to);
  await untilNothingMoves(page);
}

async function wayOf(page: Page, { axis, line, by }: Slide): Promise<{ from: Point; to: Point }> {
  const squares = boardOf(page).getByRole("gridcell");
  const size = Math.sqrt(await squares.count());
  const isBack = by > size / 2;
  const start = isBack ? size - 1 : 0;
  const square = squares.nth(axis === "row" ? line * size + start : start * size + line);
  const from = await middleOf(square);
  const far = (isBack ? by - size : by) * ((await square.boundingBox())?.width ?? 0);
  const to = axis === "row" ? { x: from.x + far, y: from.y } : { x: from.x, y: from.y + far };
  return { from, to };
}

/** Slides a row or a column with the keys, from the square that has the focus. */
export async function slideWithKeys(page: Page, { axis, line, by }: Slide) {
  const [across, along] =
    axis === "row" ? ["ArrowDown", "ArrowRight"] : ["ArrowRight", "ArrowDown"];
  const start = /^Row 1, column 1: /;
  for (const key of ["ArrowUp", "ArrowUp", "ArrowUp", "ArrowLeft", "ArrowLeft", "ArrowLeft"]) {
    await page.keyboard.press(key);
  }
  await expect(page.locator(":focus")).toHaveAccessibleName(start);
  for (let step = 0; step < line; step++) await page.keyboard.press(across);
  for (let step = 0; step < by; step++) await page.keyboard.press(`Shift+${along}`);
}

function next(puzzle: Puzzle, slides: readonly Slide[]): Slide[] {
  const each = Array.from({ length: puzzle.size }, (_, index) => index);
  return (["row", "column"] as const).flatMap((axis) =>
    each
      .filter((line) => !isHeld(puzzle, slides.length, axis, line))
      .filter((line) => linesWith(puzzle, axis, line)[0] === line)
      .flatMap((line) => each.slice(1).map((by) => ({ axis, line, by }))),
  );
}
