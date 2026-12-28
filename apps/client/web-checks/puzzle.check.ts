import { expect, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  changesWaiting,
  connectionOf,
  goTo,
  openApp,
  pageOf,
  titleOf,
  untilNothingMoves,
  wayBackFrom,
} from "./app";
import { oneViewport } from "./browser";
import { backToPuzzle, gameRowOf, openGame } from "./games";
import { saveScreenshot } from "./screenshot";
import { boardOf, slideWithFinger, slideWithKeys, slideWithMouse, solutionOf } from "./solving";

const wednesday = "2026-12-30";
const thursday = "2026-12-31";
const friday = "2027-01-01";

const aComputers = { width: 1440, height: 900 };

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  await page.clock.install({ time: `${wednesday}T10:00:00` });
  await openApp(page);
  await goTo(page, "Habits");
});

test("Yarn is explained once, played, left halfway, and ticks the day once it's solved", async ({
  page,
}, testInfo) => {
  const [first, second, third] = solutionOf(wednesday);
  if (!first || !second || !third) throw new Error("The puzzle needs three slides");
  await openGame(page, "Yarn");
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
  await page.getByRole("button", { name: "Back to the game" }).click();
  await expect.poll(() => saidOf(page)).toEqual(afterFirst);

  await backToPuzzle(page);
  await openGame(page, "Yarn");
  await expect.poll(() => saidOf(page)).toEqual(afterFirst);
  await untilNothingMoves(page);
  await slideWithFinger(page, second);
  await slideWithFinger(page, third);
  await expectSolved(page);
  await saveScreenshot(page, testInfo, "puzzle-solved");

  await backToPuzzle(page);
  await expect(gameRowOf(page, "Yarn")).toContainText("Solved");
  await untilNothingMoves(page);
  await openGame(page, "Yarn");
  await expectSolved(page);
  await backToPuzzle(page);

  await page.getByRole("slider", { name: "The daily puzzle in the quilt" }).press("ArrowLeft");
  await expect(gameRowOf(page, "Yarn")).toContainText("Not solved");
  await pageOf(page, "Daily puzzle").getByRole("button", { name: "Back to today" }).click();
  await expect(gameRowOf(page, "Yarn")).not.toContainText("Not solved");

  await wayBackFrom(page, "Daily puzzle", "Habits").click();
  await expect(page.getByRole("button", { name: "Open Daily puzzle, solved" })).toBeVisible();
  await expect(quiltOf(page)).toHaveAttribute("aria-valuetext", /: .*Daily puzzle/);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "puzzle-in-habits");
});

test(
  "the next day has another puzzle, solved offline with the keys, and one still open at midnight stays",
  {
    tag: oneViewport,
  },
  async ({ page, context }, testInfo) => {
    const [first] = solutionOf(wednesday);
    if (!first) throw new Error("The puzzle needs slides");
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
    await openGame(next, "Yarn");
    await expect(boardOf(next)).toBeVisible();
    await expect(next.getByRole("button", { name: "Undo" })).toBeHidden();
    await boardOf(next).getByRole("gridcell").first().focus();
    for (const slide of solutionOf(thursday)) await slideWithKeys(next, slide);
    await expectSolved(next);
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
    await saveScreenshot(later, testInfo, "puzzle-new-twist");
    await later.getByRole("button", { name: "Start" }).click();
    await expect(boardOf(later)).toBeVisible();
    const [slid, ...left] = solutionOf(friday);
    if (!slid) throw new Error("The puzzle needs slides");
    await slideWithMouse(later, slid);
    const beforeMidnight = await saidOf(later);
    await later.clock.fastForward("15:00:00");
    expect(await saidOf(later)).toEqual(beforeMidnight);
    for (const slide of left) await slideWithMouse(later, slide);
    await expectSolved(later, "There’s a new one today.");
    await goTo(later, "Habits");
    await expect(
      later.getByRole("button", { name: "Open Daily puzzle, not solved yet, 2 days in a row" }),
    ).toBeVisible();
  },
);

function quiltOf(page: Page) {
  return page.getByRole("slider", { name: "Every habit, by day" });
}

async function saidOf(page: Page): Promise<(string | null)[]> {
  const squares = await boardOf(page).getByRole("gridcell").all();
  return Promise.all(squares.map((square) => square.getAttribute("aria-label")));
}

async function expectSolved(page: Page, saysNext = "There’s a new one tomorrow.") {
  await expect(page.getByText("Untangled in 3 slides, the fewest possible").last()).toBeVisible();
  await expect(page.getByText(saysNext)).toBeVisible();
  await expect(page.getByRole("img", { name: "The puzzle, untangled" })).toBeVisible();
  await expect(boardOf(page)).toBeHidden();
  await untilNothingMoves(page);
}
