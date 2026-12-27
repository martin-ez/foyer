import { expect, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  changesWaiting,
  connectionOf,
  goTo,
  openApp,
  titleOf,
  untilNothingMoves,
} from "./app";
import { oneViewport } from "./browser";
import { saveScreenshot } from "./screenshot";
import { boardOf, slideWithFinger, slideWithKeys, slideWithMouse, solutionOf } from "./solving";

const wednesday = "2026-12-30";
const thursday = "2026-12-31";
const friday = "2027-01-01";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  await page.clock.install({ time: `${wednesday}T10:00:00` });
  await openApp(page);
  await goTo(page, "Habits");
});

test("the puzzle is explained once, played, left halfway, and ticked by solving it", async ({
  page,
}, testInfo) => {
  const [first, second, third] = solutionOf(wednesday);
  if (!first || !second || !third) throw new Error("The puzzle needs three slides");
  await openPuzzle(page);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Slide a row or a column",
    "Join each yarn to its two buttons",
    "Keep the colours from crossing",
    /./,
  ]);
  await saveScreenshot(page, testInfo, "puzzle-how-to-play");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(boardOf(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();

  await slideWithFinger(page, first);
  await saveScreenshot(page, testInfo, "puzzle-played");
  const afterFirst = await saidOf(page);
  await slideWithFinger(page, second);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => saidOf(page)).toEqual(afterFirst);

  await page.getByRole("button", { name: "How to play" }).click();
  await expect(boardOf(page)).toBeHidden();
  await page.getByRole("button", { name: "Back to the puzzle" }).click();
  await expect.poll(() => saidOf(page)).toEqual(afterFirst);

  await backToHabits(page);
  await openPuzzle(page);
  await expect.poll(() => saidOf(page)).toEqual(afterFirst);
  await untilNothingMoves(page);
  await slideWithFinger(page, second);
  await slideWithFinger(page, third);
  await expectSolved(page);
  await saveScreenshot(page, testInfo, "puzzle-solved");

  await backToHabits(page);
  await expect(page.getByRole("button", { name: "Open Daily puzzle, solved" })).toBeVisible();
  await expect(quiltOf(page)).toHaveAttribute("aria-valuetext", /: Daily puzzle/);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "puzzle-in-habits");
  await openPuzzle(page);
  await expectSolved(page);
});

test(
  "the next day has another puzzle, which the keys solve offline, and explains only a new twist",
  {
    tag: oneViewport,
  },
  async ({ page, context }, testInfo) => {
    const [first] = solutionOf(wednesday);
    if (!first) throw new Error("The puzzle needs slides");
    await openPuzzle(page);
    await page.getByRole("button", { name: "Start" }).click();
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
    await expect(boardOf(next)).toBeVisible();
    await expect(next.getByRole("button", { name: "Undo" })).toBeHidden();
    await boardOf(next).getByRole("gridcell").first().focus();
    for (const slide of solutionOf(thursday)) await slideWithKeys(next, slide);
    await expectSolved(next);
    await expect(titleOf(next, "Daily puzzle")).toBeFocused();
    await connection.comeBack();
    await expect.poll(() => changesWaiting(next)).toBe(0);
    await next.close();

    const later = await context.newPage();
    await later.clock.install({ time: `${friday}T10:00:00` });
    await later.goto("/puzzle");
    await expect(titleOf(later, "Daily puzzle")).toBeVisible();
    await expect(later.getByRole("heading", { level: 2 })).toHaveCount(1);
    await saveScreenshot(later, testInfo, "puzzle-new-twist");
    await later.getByRole("button", { name: "Start" }).click();
    await expect(boardOf(later)).toBeVisible();
    for (const slide of solutionOf(friday)) await slideWithMouse(later, slide);
    await expectSolved(later);
    await later.goto("/habits");
    await expect(
      later.getByRole("button", { name: "Open Daily puzzle, solved, 2 days in a row" }),
    ).toBeVisible();
  },
);

async function openPuzzle(page: Page) {
  await page.getByRole("button", { name: /^Open Daily puzzle/ }).click();
  await expect(titleOf(page, "Daily puzzle")).toBeVisible();
  await untilNothingMoves(page);
}

function backToHabits(page: Page) {
  return page.getByRole("button", { name: "Back to Habits" }).first().click();
}

function quiltOf(page: Page) {
  return page.getByRole("slider", { name: "Every habit, by day" });
}

async function saidOf(page: Page): Promise<(string | null)[]> {
  const squares = await boardOf(page).getByRole("gridcell").all();
  return Promise.all(squares.map((square) => square.getAttribute("aria-label")));
}

async function expectSolved(page: Page) {
  await expect(page.getByText("Untangled in 3 slides, the fewest possible").last()).toBeVisible();
  await expect(page.getByText("There’s a new one tomorrow.")).toBeVisible();
  await expect(page.getByRole("img", { name: "The puzzle, untangled" })).toBeVisible();
  await expect(boardOf(page)).toBeHidden();
  await untilNothingMoves(page);
}
