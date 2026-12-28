import {
  type Blanket,
  blanketOf,
  type Cloth,
  cantCover,
  clothsOf,
  isBlanketFinished,
  type LaidCloths,
  lengthOfStrip,
  nothingLaid,
  placeOnBoard,
  sizeOfCloth,
  squaresUnder,
  stillToCome,
  withCloth,
  withCut,
} from "@foyer/shared";
import { expect, type Locator, type Page } from "@playwright/test";
import { drag, fingerOn, middleOf, type Point, untilNothingMoves } from "./app";

/** Where each cloth of a day's blanket goes, and how far along its long one is cut. */
export function blanketAnswerOf(day: string): LaidCloths {
  const blanket = blanketOf(day);
  const long = blanket.twist?.is === "scissors" ? lengthOfStrip(blanket.twist.long) : 1;
  const cuts = long > 1 ? Array.from({ length: long - 1 }, (_, index) => index + 1) : [0];
  for (const cut of cuts) {
    const bare = nothingLaid(blanket);
    const answer = finish(blanket, cut > 0 ? withCut(bare, cut) : bare);
    if (answer) return answer;
  }
  throw new Error(`The blanket of ${day} has no answer`);
}

function finish(blanket: Blanket, laid: LaidCloths): LaidCloths | null {
  const waiting = stillToCome(blanket, laid).findIndex((left) => left !== null && left > 0);
  const cloths = clothsOf(blanket, laid.cut);
  for (const [index, corner] of laid.corners.entries()) {
    if (corner !== null) continue;
    for (const to of placesOf(blanket, cloths[index] as Cloth, waiting)) {
      if (cantCover(blanket, laid, index, to).length > 0) continue;
      const next = withCloth(laid, index, to);
      const answer = isBlanketFinished(blanket, next) ? next : finish(blanket, next);
      if (answer) return answer;
    }
    if (waiting < 0) return null;
  }
  return null;
}

function placesOf(blanket: Blanket, cloth: Cloth, waiting: number): number[] {
  return [...blanket.numbers].flatMap((_, square) => {
    const under = squaresUnder(blanket, cloth, placeOnBoard(blanket, square));
    return under && (waiting < 0 || under.includes(waiting)) ? [square] : [];
  });
}

/** The blanket someone makes. */
export function blanketBoardOf(page: Page): Locator {
  return page.getByRole("application", { name: /^Blanket/ });
}

/** One of its cloths, wherever it lies. */
export function clothOf(page: Page, index: number): Locator {
  return blanketBoardOf(page).getByRole("button", { name: new RegExp(`^Cloth ${index + 1},`) });
}

const aboveFinger = 64;

/** Takes a cloth to a corner of the board with a finger, below which it hangs. */
export async function layWithFinger(
  page: Page,
  { day, index, cut, corner }: { day: string; index: number; cut: number; corner: number },
  whileHeld = async () => {},
) {
  const { from, to, side } = await wayOf(page, { day, index, cut, corner });
  const { down, slideTo, up } = await fingerOn(page);
  await down(from.x, from.y);
  await slideTo(to.x, to.y + (aboveFinger * side) / 100);
  await whileHeld();
  await up();
  await untilNothingMoves(page);
}

/** Drags a cloth off the board with a finger, to another that waits beside it. */
export async function dragBeside(page: Page, index: number, another: number) {
  const from = await middleOf(clothOf(page, index));
  const to = await middleOf(clothOf(page, another));
  const { down, slideTo, up } = await fingerOn(page);
  await down(from.x, from.y);
  await slideTo(to.x, to.y);
  await up();
  await untilNothingMoves(page);
}

/** Takes a cloth to a corner of the board with the mouse. */
export async function layWithMouse(
  page: Page,
  { day, index, cut, corner }: { day: string; index: number; cut: number; corner: number },
) {
  const { from, to } = await wayOf(page, { day, index, cut, corner });
  await drag(page, from, to);
  await untilNothingMoves(page);
}

/** Takes a cloth to a corner of the board with the keys. */
export async function layWithKeys(
  page: Page,
  { day, index, corner }: { day: string; index: number; corner: number },
) {
  const { size } = blanketOf(day);
  const cloth = clothOf(page, index);
  await cloth.focus();
  await page.keyboard.press("Enter");
  await expect(cloth).toHaveAccessibleName(/held over/);
  for (let step = 1; step < size; step++) {
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowUp");
  }
  const { x, y } = placeOnBoard({ size }, corner);
  for (let step = 0; step < x; step++) await page.keyboard.press("ArrowRight");
  for (let step = 0; step < y; step++) await page.keyboard.press("ArrowDown");
  await expect(cloth).toHaveAccessibleName(new RegExp(`held over row ${y + 1}, column ${x + 1}`));
  await page.keyboard.press("Enter");
  await untilNothingMoves(page);
}

async function wayOf(
  page: Page,
  { day, index, cut, corner }: { day: string; index: number; cut: number; corner: number },
): Promise<{ from: Point; to: Point; side: number }> {
  const blanket = blanketOf(day);
  const { width, height } = sizeOfCloth(clothsOf(blanket, cut)[index] as Cloth);
  const from = await middleOf(clothOf(page, index));
  const square = blanketBoardOf(page).getByRole("gridcell").nth(corner);
  const box = await square.boundingBox();
  if (!box) throw new Error("There's no such square on the board");
  const to = { x: box.x + (width * box.width) / 2, y: box.y + (height * box.height) / 2 };
  return { from, to, side: box.width };
}
