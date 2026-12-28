import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  changesWaiting,
  goTo,
  menuOf,
  middleOf,
  openApp,
  type PageConnection,
  pageOf,
  stopTyping,
  titleOf,
  untilNothingMoves,
  wayBackFrom,
} from "./app";
import { oneViewport, onlyWide } from "./browser";
import { dayFromNow } from "./days";
import { apart, untilGrainIsSharp, visible } from "./painted";
import { saveScreenshot } from "./screenshot";

let connection: PageConnection;

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  connection = await openApp(page);
  await goTo(page, "Habits");
});

test("a habit is added, ticked by its row, and opened by its arrow", async ({ page }, testInfo) => {
  await page.getByRole("button", { name: "Add something" }).click();
  await expect(page.locator("textarea:focus")).toBeVisible();
  await page.keyboard.type("Water the herbs");
  await expect(page.locator("textarea:focus")).toBeInViewport({ ratio: 1 });
  await expect.poll(() => isUnder(page, "Tools")).toBe(false);
  await saveScreenshot(page, testInfo, "habits-adding");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Write a letter");
  await stopTyping(page);
  await tickOf(page, "Water the herbs").click();
  await expect(untickOf(page, "Water the herbs")).toBeVisible();
  await expect(quiltOf(page)).toHaveAttribute("aria-valuetext", /: Stretch and Water the herbs$/);

  await tickOf(page, "Read").click();
  await expect(page.getByRole("button", { name: "Untick Read, 7 days in a row" })).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "habits-ticked");
  await open(page, "Read");
  const habit = pageOf(page, "Read");
  await expect(habit.getByText("Done", { exact: true })).toBeVisible();
  await expect(habit.getByText("Also Stretch and Water the herbs")).toBeVisible();
  await saveScreenshot(page, testInfo, "habit-page");
  await untickOf(page, "Read. Done. Also Stretch and Water the herbs").click();
  await expect(habit.getByText("Not yet", { exact: true })).toBeVisible();
});

test("a habit's first tick paints its row, and unticking takes the paint away", async ({
  page,
}, testInfo) => {
  await page.getByRole("button", { name: "Add something" }).click();
  await page.keyboard.type("Water the herbs");
  await stopTyping(page);
  await tickOf(page, "Water the herbs").scrollIntoViewIfNeeded();
  await untilNothingMoves(page);
  await untilGrainIsSharp(page);
  const row = tickOf(page, "Water the herbs");
  const arrow = page.getByRole("button", { name: "Open Water the herbs" }).first();
  const [middle, end] = [await partOf(row, 0.6), await partOf(arrow, 0)];
  const bare = [await middle(), await end()] as const;
  const inMiddle = async () => apart(page, bare[0], await middle());
  const atEnd = async () => apart(page, bare[1], await end());

  await tickOf(page, "Water the herbs").click();
  await expect.poll(inMiddle, { intervals: [50] }).toBeGreaterThan(visible);
  await saveScreenshot(page, testInfo, "habit-first-tick");
  await expect.poll(inMiddle, { intervals: [100] }).toBeLessThan(visible);
  expect(await atEnd()).toBeGreaterThan(visible);

  await untickOf(page, "Water the herbs").click();
  await expect.poll(atEnd, { intervals: [50] }).toBe(0);
  await tickOf(page, "Water the herbs").click();
  await expect.poll(inMiddle, { intervals: [50] }).toBeGreaterThan(visible);
  await untickOf(page, "Water the herbs").click();
  await expect.poll(inMiddle, { intervals: [50] }).toBe(0);
  expect(await atEnd()).toBe(0);
});

test("a habit's row is painted over from its own page, but not when it's done already", async ({
  page,
}) => {
  await open(page, "Read");
  const tick = pageOf(page, "Read").getByRole("button", { name: /^Tick Read\. Not yet/ });
  await untilNothingMoves(page);
  await untilGrainIsSharp(page);
  const onPage = await partOf(tick, 0.6);
  const bareOnPage = await onPage();
  await tick.click();
  await expect
    .poll(async () => apart(page, bareOnPage, await onPage()), { intervals: [50] })
    .toBeGreaterThan(visible);

  await wayBackFrom(page, "Read", "Habits").click();
  await goTo(page, "Today");
  await goTo(page, "Habits");
  await untickOf(page, "Read").scrollIntoViewIfNeeded();
  await untilNothingMoves(page);
  const inList = await partOf(untickOf(page, "Read"), 0.4);
  const onceBack = await inList();
  await untickOf(page, "Read").click();
  await untilNothingMoves(page);
  expect(await apart(page, onceBack, await inList())).toBeLessThan(visible);
});

test("a habit gets another colour and icon from its menu", async ({ page }, testInfo) => {
  await open(page, "Read");
  await pageMenuOf(page).click();
  await page.getByRole("button", { name: "Colour: Slate" }).click();
  await page.getByRole("radio", { name: "Plum" }).click();
  await expect(page.getByRole("radio", { name: "Plum" })).toBeChecked();
  await saveScreenshot(page, testInfo, "habit-colour");
  await page.keyboard.press("Escape");
  await pageMenuOf(page).click();
  await expect(page.getByRole("button", { name: "Colour: Plum" })).toBeVisible();
  await page.getByRole("button", { name: "Icon", exact: true }).click();
  const icon = page.getByRole("dialog", { name: "Icon" }).getByRole("radio", { name: "Guitar" });
  await page.getByRole("textbox", { name: "Find an icon" }).fill("guitar");
  await icon.first().click();
  await pageMenuOf(page).click();
  await page.getByRole("button", { name: "Icon", exact: true }).click();
  await expect(icon.first()).toBeChecked();
});

test("a habit with a date is in Today, where a tick is the same as in Habits", async ({
  page,
}, testInfo) => {
  await open(page, "Read");
  await page.getByRole("button", { name: "Add a date" }).click();
  await page.getByRole("button", { name: "Today", exact: true }).last().click();
  await page.getByRole("tab", { name: /^Repeats/ }).click();
  await page.getByRole("radio", { name: "Every day", exact: true }).click();
  await stopTyping(page);
  await pageOf(page, "Read").getByRole("button", { name: "Habits", exact: true }).click();
  await expect(titleOf(page, "Read")).toBeHidden();
  await goTo(page, "Today");
  const ring = page.getByRole("button", { name: "Tick Read" });
  await ring.scrollIntoViewIfNeeded();
  await ring.click();
  await expect(page.getByRole("button", { name: "Untick Read" })).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "habit-in-today");
  await goTo(page, "Habits");
  await expect(page.getByRole("button", { name: "Untick Read, 7 days in a row" })).toBeVisible();
});

test("a day of the quilt shows what was done then, and takes what was forgotten", async ({
  page,
}, testInfo) => {
  const quilt = quiltOf(page);
  await quilt.focus();
  for (const key of ["ArrowLeft", "ArrowLeft", "ArrowUp"]) await page.keyboard.press(key);
  const day = dayFromNow(-15).long;
  await expect(quilt).toHaveAttribute("aria-valuetext", new RegExp(`^${day}: `));
  await expect(page.getByRole("heading", { name: day })).toBeVisible();
  await saveScreenshot(page, testInfo, "habits-another-day");
  await tickOf(page, "Read").click();
  await expect(untickOf(page, "Read")).toBeVisible();
  await expect(quilt).toHaveAttribute("aria-valuetext", new RegExp(`^${day}: Read`));
  await page.getByRole("button", { name: "Back to today" }).click();
  await expect(page.getByRole("heading", { name: "Today", level: 2 })).toBeVisible();

  const { x, y } = await middleOf(quilt);
  await page.touchscreen.tap(x, y);
  await expect(page.getByRole("button", { name: "Back to today" })).toBeVisible();
});

test("another day of a habit shows its tick as it was, and only a tick of that day draws one", async ({
  page,
}) => {
  await open(page, "Read");
  const habit = pageOf(page, "Read");
  await expect(habit.getByText("Not yet", { exact: true })).toBeVisible();
  await quiltOfRead(page).focus();
  await page.keyboard.press("ArrowUp");
  await expect(habit.getByText("Done", { exact: true })).toBeVisible();
  expect(await movesOn(page)).toBe(0);

  await untickOf(page, "Read. Done").click();
  await expect(habit.getByText("Not ticked", { exact: true })).toBeVisible();
  await untilNothingMoves(page);
  await tickOf(page, "Read. Not ticked").click();
  await expect.poll(() => movesOn(page), { intervals: [50] }).toBeGreaterThan(0);
});

test("the quilt stays where someone scrolled it, also when they leave at once", {
  tag: onlyWide,
}, async ({ page }) => {
  await untilNothingMoves(page);
  const month = quiltOf(page)
    .getByText(/^[A-Z][a-z]{2}$/)
    .nth(5);
  const today = await menuOf(page).getByRole("button", { name: "Today" }).elementHandle();
  const scrolledTo = await month.evaluate(async (name, away) => {
    name.scrollIntoView({ inline: "center", block: "nearest" });
    const { x } = name.getBoundingClientRect();
    for (let frame = 0; frame < 2; frame += 1) await new Promise(requestAnimationFrame);
    (away as HTMLElement | null)?.click();
    return x;
  }, today);
  await expect(titleOf(page, "Today")).toBeVisible();
  await goTo(page, "Habits");
  await untilNothingMoves(page);
  expect((await month.boundingBox())?.x).toBeCloseTo(scrolledTo, 0);
});

test("the quilt stays where it is as a habit beside it opens and closes", {
  tag: onlyWide,
}, async ({ page }) => {
  const quilt = quiltOf(page);
  const staysPut = async () => {
    const before = await placeOf(quilt);
    await open(page, "Stretch");
    await close(page, "Stretch");
    expect(await placeOf(quilt)).toBeCloseTo(before, 0);
  };
  await untilNothingMoves(page);
  await staysPut();
  for (const back of [100, 5000]) {
    await scrollBack(quilt, back);
    await staysPut();
  }
  const atItsStart = await placeOf(quilt);
  await quilt.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => placeOf(quilt), { intervals: [50] }).toBeLessThan(atItsStart - 50);
  await staysPut();
});

test("a habit's own quilt opens where someone scrolled it, and leaves the one beside it alone", {
  tag: onlyWide,
}, async ({ page }) => {
  await untilNothingMoves(page);
  const before = await placeOf(quiltOf(page));
  await open(page, "Read");
  await scrollBack(quiltOfRead(page), 300);
  const scrolledTo = await placeOf(quiltOfRead(page));
  await close(page, "Read");
  expect(await placeOf(quiltOf(page))).toBeCloseTo(before, 0);
  await open(page, "Read");
  expect(await placeOf(quiltOfRead(page))).toBeCloseTo(scrolledTo, 0);
});

test("a deleted habit leaves its days in the quilt, and starts again", async ({
  page,
}, testInfo) => {
  await open(page, "Guitar");
  await pageMenuOf(page).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("status")).toContainText("Its days stay in the quilt");
  await expect(tickOf(page, "Guitar")).toBeHidden();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(titleOf(page, "Guitar")).toBeVisible();
  await wayBackFrom(page, "Guitar", "Habits").click();

  const quilt = quiltOf(page);
  await quilt.focus();
  await expect(async () => {
    await page.keyboard.press("ArrowLeft");
    await expect(quilt).toHaveAttribute("aria-valuetext", /Cold shower/, { timeout: 50 });
  }).toPass({ intervals: [0] });
  await open(page, "Cold shower");
  const habit = pageOf(page, "Cold shower");
  await expect(habit.getByText(/^Deleted in /)).toBeVisible();
  await pageMenuOf(page).click();
  await saveScreenshot(page, testInfo, "habit-deleted");
  await page.getByRole("button", { name: "Start it again" }).click();
  await expect(habit.getByText("Not yet", { exact: true })).toBeVisible();
  await wayBackFrom(page, "Cold shower", "Habits").click();
  await expect(tickOf(page, "Cold shower")).toBeVisible();
});

test("habits are added, ticked and deleted offline", { tag: oneViewport }, async ({ page }) => {
  await connection.goOffline();
  await page.getByRole("button", { name: "Add something" }).click();
  await page.keyboard.type("Water the herbs");
  await stopTyping(page);
  await tickOf(page, "Water the herbs").click();
  await expect(untickOf(page, "Water the herbs")).toBeVisible();
  await open(page, "Guitar");
  await pageMenuOf(page).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(tickOf(page, "Guitar")).toBeHidden();
  await connection.comeBack();
  await expect.poll(() => changesWaiting(page), { timeout: 20_000 }).toBe(0);
  await page.reload();
  await expect(untickOf(page, "Water the herbs")).toBeVisible();
  await expect(tickOf(page, "Guitar")).toBeHidden();
});

const quiltOf = (page: Page) => page.getByRole("slider", { name: "Every habit, by day" });
const quiltOfRead = (page: Page) => page.getByRole("slider", { name: "Read in the quilt" });
const tickOf = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^Tick ${name}`) }).first();
const untickOf = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^Untick ${name}`) }).first();
const pageMenuOf = (page: Page) => page.getByRole("button", { name: "More for this page" });

async function placeOf(quilt: Locator): Promise<number> {
  const month = quilt.getByText(/^[A-Z][a-z]{2}$/).last();
  return (await month.boundingBox())?.x ?? Number.NaN;
}

async function scrollBack(quilt: Locator, by: number) {
  const before = await placeOf(quilt);
  const { x, y } = await middleOf(quilt);
  await quilt.page().mouse.move(x, y);
  await quilt.page().mouse.wheel(-by, 0);
  await expect.poll(() => placeOf(quilt), { intervals: [50] }).toBeGreaterThan(before + 50);
}

async function partOf(row: Locator, share: number) {
  const box = await row.boundingBox();
  if (!box) throw new Error("The habit has no row on the page.");
  const clip = { x: box.x + share * box.width, y: box.y + 10, width: 40, height: box.height - 20 };
  return async () => (await row.page().screenshot({ clip })).toString("base64");
}

function movesOn(page: Page): Promise<number> {
  return page.evaluate(() => document.getAnimations().length);
}

async function isUnder(page: Page, toolbar: string) {
  const [words, tools] = [
    await page.locator("textarea:focus").boundingBox(),
    await page.getByRole("toolbar", { name: toolbar }).boundingBox(),
  ];
  return !words || !tools || (words.y + words.height > tools.y && words.y < tools.y + tools.height);
}

async function open(page: Page, name: string) {
  await page.getByRole("button", { name: `Open ${name}`, exact: true }).click();
  await expect(titleOf(page, name)).toBeVisible();
  await untilNothingMoves(page);
}

async function close(page: Page, name: string) {
  await wayBackFrom(page, name, "Habits").click();
  await expect(titleOf(page, name)).toBeHidden();
  await untilNothingMoves(page);
}
