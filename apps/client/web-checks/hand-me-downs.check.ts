import { type BrowserContext, expect, type Page, test } from "@playwright/test";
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
import { backToPuzzle, gameRowOf, openGame } from "./games";
import {
  answerOf,
  handWithFinger,
  handWithKeys,
  handWithMouse,
  letterOn,
  wordOn,
  wordsOf,
  wordsOn,
} from "./handing";
import { blanketAnswerOf, layWithFinger } from "./laying";
import { saveScreenshot } from "./screenshot";
import { slideWithFinger, solutionOf } from "./solving";

const monday = "2026-12-28";
const tuesday = "2026-12-29";
const inSpanish = "2027-01-06";

const aComputers = { width: 1440, height: 900 };

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  await page.clock.install({ time: `${monday}T10:00:00` });
  await openApp(page);
  await goTo(page, "Habits");
});

test("Hand-me-downs is explained once, played with a finger, left halfway, and solved", async ({
  page,
}, testInfo) => {
  const answer = answerOf(monday);
  const [first, second, last] = answer;
  if (!first || !second || !last) throw new Error("The words need three letters");
  const { words } = wordsOf(monday);

  await openGame(page, "Hand-me-downs");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Every arrow carries one letter",
    "Drop it where it fits",
    "Every word becomes a new one",
  ]);
  await saveScreenshot(page, testInfo, "hand-me-downs-how-to-play");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(wordsOn(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();

  await letterOn(page, first).tap();
  await expect(wordOn(page, first.from)).not.toContainText(`: ${words[first.from]},`);
  const handed = wordsOn(page).getByRole("button", { name: `${first.name}, handed to word 2` });
  await handed.tap();
  await expect(handed).toBeHidden();
  await expect(wordOn(page, first.from)).toContainText(`: ${words[first.from]},`);

  await page.getByRole("button", { name: "Start over" }).click();
  await handWithFinger(page, first);
  await expect(wordOn(page, first.from)).toContainText("a new word");
  await saveScreenshot(page, testInfo, "hand-me-downs-played");
  const afterFirst = await saidOf(page);
  await handWithFinger(page, second);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => saidOf(page)).toEqual(afterFirst);

  await page.getByRole("button", { name: "How to play" }).click();
  await expect(wordsOn(page)).toBeHidden();
  await page.getByRole("button", { name: "Back to the game" }).click();
  await expect.poll(() => saidOf(page)).toEqual(afterFirst);

  await backToPuzzle(page);
  await expect(gameRowOf(page, "Hand-me-downs")).toContainText("Started");
  await openGame(page, "Hand-me-downs");
  await expect.poll(() => saidOf(page)).toEqual(afterFirst);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();
  for (const hands of answer) await handWithFinger(page, hands);
  await expectSolved(page, "Four new words");
  await saveScreenshot(page, testInfo, "hand-me-downs-solved");
});

test("the other games are there under each one that's solved, and all make one day", async ({
  page,
}, testInfo) => {
  await openGame(page, "Hand-me-downs");
  await page.getByRole("button", { name: "Start" }).click();
  for (const hands of answerOf(monday)) await handWithFinger(page, hands);
  await expectSolved(page, "Four new words");
  await expect(page.getByRole("heading", { name: "Also today" })).toBeVisible();

  await gameRowOf(page, "Yarn").click();
  await expect(titleOf(page, "Yarn")).toBeVisible();
  await untilNothingMoves(page);
  await page.getByRole("button", { name: "Start" }).click();
  for (const slide of solutionOf(monday)) await slideWithFinger(page, slide);
  await expect(page.getByRole("heading", { name: "Also today" })).toBeVisible();
  await expect(gameRowOf(page, "Hand-me-downs")).toContainText("Solved");

  await gameRowOf(page, "Blanket").click();
  await expect(titleOf(page, "Blanket")).toBeVisible();
  await untilNothingMoves(page);
  await page.getByRole("button", { name: "Start" }).click();
  const { corners, cut } = blanketAnswerOf(monday);
  for (const [index, corner] of corners.entries()) {
    await layWithFinger(page, { day: monday, index, cut, corner: corner as number });
  }
  await expect(page.getByRole("heading", { name: "Also solved today" })).toBeVisible();
  await expect(gameRowOf(page, "Hand-me-downs")).toContainText("Solved");
  await gameRowOf(page, "Hand-me-downs").click();
  await expectSolved(page, "Four new words");

  await backToPuzzle(page);
  await expect(page.getByRole("listitem").filter({ hasText: "Solved" })).toHaveText([
    /^Yarn/,
    /^Hand-me-downs/,
    /^Blanket/,
  ]);
  await saveScreenshot(page, testInfo, "puzzle-games");
  const quilt = page.getByRole("slider", { name: "The daily puzzle in the quilt" });
  await expect(quilt).toHaveAttribute("aria-valuetext", /28 December: .*Daily puzzle/);
  await quilt.press("ArrowLeft");
  await expect(gameRowOf(page, "Hand-me-downs")).toContainText("Not solved");
});

test(
  "a day in Spanish is played offline with the keys, and a forked one with a computer's mouse",
  { tag: oneViewport },
  async ({ page, context }, testInfo) => {
    await openGame(page, "Hand-me-downs");
    await page.getByRole("button", { name: "Start" }).click();
    await expect.poll(() => changesWaiting(page)).toBe(0);
    await page.close();

    const spanish = await openOn(context, inSpanish);
    const connection = await connectionOf(spanish);
    await spanish.goto("/habits");
    await expect(titleOf(spanish, "Habits")).toBeVisible();
    await openGame(spanish, "Yarn");
    await connection.goOffline();
    await backToPuzzle(spanish);
    await openGame(spanish, "Hand-me-downs");
    await expect(spanish.getByText("En español, sin acentos")).toBeVisible();
    await expect(wordOn(spanish, 0).locator("[lang=es]")).toHaveText(
      wordsOf(inSpanish).words[0] ?? "",
    );
    await saveScreenshot(spanish, testInfo, "hand-me-downs-in-spanish");
    const [first, ...left] = answerOf(inSpanish);
    if (!first) throw new Error("The words need letters");
    await handWithKeys(spanish, first);
    await expect(spanish.locator(":focus")).toHaveAccessibleName(`${first.name}, handed to word 2`);
    await spanish.keyboard.press("Tab");
    await expect(spanish.locator(":focus")).toHaveAccessibleName(/word [23]$/);
    await spanish.keyboard.press("Shift+Tab");
    await expect(spanish.locator(":focus")).toHaveAccessibleName(`${first.name}, handed to word 2`);
    for (const hands of left) await handWithKeys(spanish, hands);
    await expectSolved(spanish, "Five new words");
    await expect(titleOf(spanish, "Hand-me-downs")).toBeFocused();
    await expect(spanish.getByText("Wednesday 6 January, en español")).toBeVisible();
    await connection.comeBack();
    await expect.poll(() => changesWaiting(spanish)).toBe(0);
    await spanish.close();

    const computer = await openOn(context, tuesday);
    await computer.setViewportSize(aComputers);
    await computer.goto("/hand-me-downs");
    await expect(wordsOn(computer)).toBeVisible();
    await untilNothingMoves(computer);
    for (const hands of answerOf(tuesday)) await handWithMouse(computer, hands);
    await expectSolved(computer, "Four new words");
    await saveScreenshot(computer, testInfo, "hand-me-downs-solved-on-computer");
  },
);

async function openOn(context: BrowserContext, day: string): Promise<Page> {
  const page = await context.newPage();
  await page.clock.install({ time: `${day}T10:00:00` });
  return page;
}

function saidOf(page: Page): Promise<string[]> {
  return wordsOn(page)
    .getByText(/^Word \d: /)
    .allTextContents();
}

async function expectSolved(page: Page, says: string) {
  await expect(page.getByText(says).last()).toBeVisible();
  await expect(page.getByText("There’s a new one tomorrow.")).toBeVisible();
  await expect(page.getByRole("img", { name: /^The words, each a new one: / })).toBeVisible();
  await expect(wordsOn(page)).toBeHidden();
  await untilNothingMoves(page);
}
