import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  changesWaiting,
  connectionOf,
  goTo,
  middleOf,
  openApp,
  titleOf,
  untilNothingMoves,
} from "./app";
import { oneViewport } from "./browser";
import {
  blanketAnswerOf,
  blanketBoardOf,
  clothOf,
  dragBeside,
  layWithFinger,
  layWithKeys,
  layWithMouse,
} from "./laying";
import { saveScreenshot } from "./screenshot";
import { boardOf, slideWithFinger, slideWithKeys, slideWithMouse, solutionOf } from "./solving";

type GameTitle = "Yarn" | "Blanket";

const wednesday = "2026-12-30";
const thursday = "2026-12-31";
const friday = "2027-01-01";
const saturday = "2027-01-02";

const aComputers = { width: 1440, height: 900 };

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  await page.clock.install({ time: `${wednesday}T10:00:00` });
  await openApp(page);
  await goTo(page, "Habits");
});

test("Yarn is picked, explained once, left halfway, and ticks the puzzle once it's solved", async ({
  page,
}, testInfo) => {
  const [first, second, third] = solutionOf(wednesday);
  if (!first || !second || !third) throw new Error("The puzzle needs three slides");
  await openPuzzle(page);
  await expect(page.getByRole("listitem").filter({ hasText: /Yarn|Blanket/ })).toHaveText([
    /^Yarn/,
    /^Blanket/,
  ]);
  await saveScreenshot(page, testInfo, "puzzle-games");
  await openGame(page, "Yarn");
  await expect(explainedOn(page)).toHaveText([
    "Slide a row or a column",
    "Join each yarn to its two buttons",
    "Keep the colours from crossing",
    /./,
  ]);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(boardOf(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();

  await slideWithFinger(page, first);
  await saveScreenshot(page, testInfo, "yarn-played");
  const afterFirst = await saidOf(page);
  await slideWithFinger(page, second);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => saidOf(page)).toEqual(afterFirst);

  await page.getByRole("button", { name: "How to play" }).click();
  await expect(boardOf(page)).toBeHidden();
  await page.getByRole("button", { name: "Back to the puzzle" }).click();
  await expect.poll(() => saidOf(page)).toEqual(afterFirst);

  await backToGames(page);
  await expect(gameRow(page, "Yarn")).toHaveAccessibleName(/Started/);
  await openGame(page, "Yarn");
  await expect.poll(() => saidOf(page)).toEqual(afterFirst);
  await untilNothingMoves(page);
  await slideWithFinger(page, second);
  await slideWithFinger(page, third);
  await expectUntangled(page);
  await saveScreenshot(page, testInfo, "yarn-solved");
  await expect(gameRow(page, "Blanket")).toBeVisible();

  await backToGames(page);
  await expect(gameRow(page, "Yarn")).toHaveAccessibleName(/Solved/);
  await page.getByRole("slider", { name: "The daily puzzle in the quilt" }).press("ArrowLeft");
  await expect(gameRow(page, "Yarn")).toHaveAccessibleName(/Not solved/);
  await page.getByRole("button", { name: "Back to today" }).last().click();
  await expect(gameRow(page, "Yarn")).toHaveAccessibleName(/Solved/);
  await seeHabits(page);
  await expect(page.getByRole("button", { name: "Open Daily puzzle, solved" })).toBeVisible();
  await expect(quiltOf(page)).toHaveAttribute("aria-valuetext", /: Daily puzzle/);
});

test("Blanket is explained once with the twist of its day, left halfway, and finished", async ({
  page,
}, testInfo) => {
  const { corners, cut } = blanketAnswerOf(wednesday);
  const lay = (index: number, whileHeld?: () => Promise<void>) =>
    layWithFinger(
      page,
      { day: wednesday, index, cut, corner: corners[index] as number },
      whileHeld,
    );
  await openPuzzle(page);
  await openGame(page, "Blanket");
  await expect(explainedOn(page)).toHaveText([/./, /./, /./, /cat/]);
  await saveScreenshot(page, testInfo, "blanket-how-to-play");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(blanketBoardOf(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();
  const untouched = await numbersOf(page);
  expect(untouched.filter((said) => said?.includes("the cat is asleep here"))).toHaveLength(2);

  await lay(0, async () => {
    await expect(clothOf(page, 0)).toHaveAccessibleName(/held over .+, it fits$/);
    expect(await numbersOf(page)).not.toEqual(untouched);
    await saveScreenshot(page, testInfo, "blanket-held");
  });
  await expect(clothOf(page, 0)).toHaveAccessibleName(/, on row \d, column \d$/);
  const withOne = await numbersOf(page);
  await lay(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => numbersOf(page)).toEqual(withOne);

  await page.getByRole("button", { name: "How to play" }).click();
  await expect(blanketBoardOf(page)).toBeHidden();
  await page.getByRole("button", { name: "Back to the puzzle" }).click();
  await backToGames(page);
  await expect(gameRow(page, "Blanket")).toHaveAccessibleName(/Started/);
  await openGame(page, "Blanket");
  await expect.poll(() => numbersOf(page)).toEqual(withOne);

  const lies = await middleOf(clothOf(page, 0));
  await page.touchscreen.tap(lies.x, lies.y);
  await untilNothingMoves(page);
  await expect(clothOf(page, 0)).toHaveAccessibleName(/, beside the board$/);
  await expect.poll(() => numbersOf(page)).toEqual(untouched);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => numbersOf(page)).toEqual(withOne);
  await untilNothingMoves(page);
  await dragBeside(page, 0, corners.length - 1);
  await expect(clothOf(page, 0)).toHaveAccessibleName(/, beside the board$/);
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  for (const index of corners.keys()) await lay(index);
  await expectFinished(page);
  await saveScreenshot(page, testInfo, "blanket-finished");
  await expect(gameRow(page, "Yarn")).toBeVisible();

  await backToGames(page);
  await expect(gameRow(page, "Blanket")).toHaveAccessibleName(/Solved/);
  await seeHabits(page);
  await expect(page.getByRole("button", { name: "Open Daily puzzle, solved" })).toBeVisible();
});

test("the next day has other yarn, solved offline with the keys, and one still open at midnight stays", {
  tag: oneViewport,
}, async ({ page, context }) => {
  const [first] = solutionOf(wednesday);
  if (!first) throw new Error("The puzzle needs slides");
  await openPuzzle(page);
  await openGame(page, "Yarn");
  await page.getByRole("button", { name: "Start" }).click();
  const untouched = await saidOf(page);
  await slideWithFinger(page, first);
  await page.getByRole("button", { name: "Start over" }).click();
  await expect.poll(() => saidOf(page)).toEqual(untouched);
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();
  await slideWithFinger(page, first);
  await expect.poll(() => changesWaiting(page)).toBe(0);
  await page.close();

  const next = await context.newPage();
  await next.clock.install({ time: `${thursday}T10:00:00` });
  const connection = await connectionOf(next);
  await next.goto("/habits");
  await expect(titleOf(next, "Habits")).toBeVisible();
  await connection.goOffline();
  await openPuzzle(next);
  await openGame(next, "Yarn");
  await expect(boardOf(next)).toBeVisible();
  await expect(next.getByRole("button", { name: "Undo" })).toBeHidden();
  await boardOf(next).getByRole("gridcell").first().focus();
  for (const slide of solutionOf(thursday)) await slideWithKeys(next, slide);
  await expectUntangled(next);
  await expect(titleOf(next, "Yarn")).toBeFocused();
  await connection.comeBack();
  await expect.poll(() => changesWaiting(next)).toBe(0);
  await next.close();

  const later = await context.newPage();
  await later.setViewportSize(aComputers);
  await later.clock.install({ time: `${friday}T10:00:00` });
  await later.goto("/yarn");
  await expect(titleOf(later, "Yarn")).toBeVisible();
  await expect(later.getByRole("heading", { name: "Tied together" })).toBeVisible();
  await expect(later.getByRole("heading", { name: "Slide a row or a column" })).toBeHidden();
  await later.getByRole("button", { name: "Start" }).click();
  await expect(boardOf(later)).toBeVisible();
  const [slid, ...left] = solutionOf(friday);
  if (!slid) throw new Error("The puzzle needs slides");
  await slideWithMouse(later, slid);
  const beforeMidnight = await saidOf(later);
  await later.clock.fastForward("15:00:00");
  expect(await saidOf(later)).toEqual(beforeMidnight);
  for (const slide of left) await slideWithMouse(later, slide);
  await expectUntangled(later, "There’s a new one today.");
  await goTo(later, "Habits");
  await expect(
    later.getByRole("button", { name: "Open Daily puzzle, not solved yet, 2 days in a row" }),
  ).toBeVisible();
});

test(
  "each day has another blanket: finished offline with the keys, then with the mouse on a computer",
  {
    tag: oneViewport,
  },
  async ({ page, context }, testInfo) => {
    await openPuzzle(page);
    await openGame(page, "Blanket");
    await page.getByRole("button", { name: "Start" }).click();
    await expect(blanketBoardOf(page)).toBeVisible();
    await expect.poll(() => changesWaiting(page)).toBe(0);
    await page.close();

    const next = await context.newPage();
    await next.clock.install({ time: `${thursday}T10:00:00` });
    const connection = await connectionOf(next);
    await next.goto("/habits");
    await expect(titleOf(next, "Habits")).toBeVisible();
    await connection.goOffline();
    await openPuzzle(next);
    await openGame(next, "Blanket");
    await expect(blanketBoardOf(next)).toBeVisible();
    const answer = blanketAnswerOf(thursday);
    await clothOf(next, 0).focus();
    await next.keyboard.press("Enter");
    await expect(clothOf(next, 0)).toHaveAccessibleName(/held over row 1, column 1/);
    await next.keyboard.press("Escape");
    await expect(clothOf(next, 0)).toHaveAccessibleName(/, beside the board$/);
    await pressAsReader(clothOf(next, 0));
    await expect(clothOf(next, 0)).toHaveAccessibleName(/held over row 1, column 1/);
    await next.keyboard.press("Escape");
    for (const [index, corner] of answer.corners.entries()) {
      await layWithKeys(next, { day: thursday, index, corner: corner as number });
    }
    await expectFinished(next);
    await expect(titleOf(next, "Blanket")).toBeFocused();
    await connection.comeBack();
    await expect.poll(() => changesWaiting(next)).toBe(0);
    await next.close();

    const later = await context.newPage();
    await later.setViewportSize(aComputers);
    await later.clock.install({ time: `${friday}T10:00:00` });
    await finishTwist(later, friday, async () => {
      await expect(explainedOn(later)).toHaveText([/ribbon/]);
      await saveScreenshot(later, testInfo, "blanket-new-twist");
    });
    await later.close();

    const last = await context.newPage();
    await last.setViewportSize(aComputers);
    await last.clock.install({ time: `${saturday}T10:00:00` });
    await finishTwist(last, saturday, async () => {
      await expect(explainedOn(last)).toHaveText([/scissors/]);
    });
  },
);

async function finishTwist(page: Page, day: string, explained: () => Promise<void>) {
  const { corners, cut } = blanketAnswerOf(day);
  await page.goto("/blanket");
  await expect(titleOf(page, "Blanket")).toBeVisible();
  await explained();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(blanketBoardOf(page)).toBeVisible();
  await untilNothingMoves(page);
  if (cut > 0) {
    await cutLineAt(page, cut).click();
    await untilNothingMoves(page);
    await expect(cutLineAt(page, cut)).toBeHidden();
    await clothOf(page, corners.length - 1).click();
    await untilNothingMoves(page);
    await expect(cutLineAt(page, cut)).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await untilNothingMoves(page);
    await expect(cutLineAt(page, cut)).toBeHidden();
    await page.getByRole("button", { name: "Undo" }).click();
    await untilNothingMoves(page);
    await cutLineAt(page, cut).click();
    await untilNothingMoves(page);
  }
  for (const [index, corner] of corners.entries()) {
    await layWithMouse(page, { day, index, cut, corner: corner as number });
  }
  await expectFinished(page);
}

function explainedOn(page: Page) {
  return page.getByRole("listitem").getByRole("heading", { level: 2 });
}

function pressAsReader(button: Locator) {
  return button.evaluate((element: HTMLElement) => element.click());
}

function cutLineAt(page: Page, along: number) {
  return blanketBoardOf(page)
    .getByRole("button", { name: /^Cut/ })
    .nth(along - 1);
}

async function openPuzzle(page: Page) {
  await page.getByRole("button", { name: /^Open Daily puzzle/ }).click();
  await expect(titleOf(page, "Daily puzzle")).toBeVisible();
  await untilNothingMoves(page);
}

function gameRow(page: Page, name: GameTitle) {
  return page.getByRole("button", { name: new RegExp(`^${name}`) });
}

async function openGame(page: Page, name: GameTitle) {
  await gameRow(page, name).click();
  await expect(titleOf(page, name)).toBeVisible();
  await untilNothingMoves(page);
}

async function backToGames(page: Page) {
  await page.getByRole("button", { name: "Back to Daily puzzle" }).first().click();
  await expect(titleOf(page, "Daily puzzle")).toBeVisible();
  await untilNothingMoves(page);
}

async function seeHabits(page: Page) {
  const back = page.getByRole("button", { name: "Back to Habits" }).first();
  if (await back.isVisible()) await back.click();
}

function quiltOf(page: Page) {
  return page.getByRole("slider", { name: "Every habit, by day" });
}

function saidOf(page: Page): Promise<(string | null)[]> {
  return boardOf(page)
    .getByRole("gridcell")
    .evaluateAll((squares) => squares.map((square) => square.getAttribute("aria-label")));
}

function numbersOf(page: Page): Promise<(string | null)[]> {
  return blanketBoardOf(page)
    .getByRole("gridcell")
    .evaluateAll((squares) => squares.map((square) => square.getAttribute("aria-label")));
}

async function expectUntangled(page: Page, saysNext = "There’s a new one tomorrow.") {
  await expect(page.getByText("Untangled in 3 slides, the fewest possible").last()).toBeVisible();
  await expect(page.getByText(saysNext)).toBeVisible();
  await expect(page.getByRole("img", { name: "The puzzle, untangled" })).toBeVisible();
  await expect(boardOf(page)).toBeHidden();
  await untilNothingMoves(page);
}

async function expectFinished(page: Page) {
  await expect(page.getByText("The blanket is finished").last()).toBeVisible();
  await expect(page.getByText("There’s a new one tomorrow.")).toBeVisible();
  await expect(blanketBoardOf(page)).toBeHidden();
  await untilNothingMoves(page);
}
