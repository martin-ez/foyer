import { a4Portrait } from "@foyer/shared";
import { Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { inkColours } from "../src/ink/pencil-choice";
import { openingCamera, type Point, pointOnPage } from "../src/page/sheet-camera";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { framesSentBy, handwriting, inkDevice, inkPixels, lastInkPulled, line, penOn } from "./ink";
import { saveScreenshot } from "./screenshot";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  addUnderOpenTask,
  boxOf,
  bundleBuildTimeout,
  itemPage,
  lyingStill,
  openSpace,
  openSpaceOfItsOwn,
  stickerOf,
  taskRow,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

test("draws the ink another device writes above the page's stickers, moving with them, and takes away what it erases", async ({
  page,
}, testInfo) => {
  const sent = framesSentBy(page);
  const space = await openSpaceOfItsOwn(page);
  const party = await addTask(page, `Party ${Date.now()}`);
  await taskRow(page, party).click();
  const cake = `Cake ${Date.now()}`;
  await addUnderOpenTask(page, party, cake);
  const sticker = stickerOf(page, cake);
  await expect(sticker).toBeVisible();
  const sheet = sheetOf(page, party);
  const pageId = await lastInkPulled(sent);
  const iPad = await inkDevice(page);
  expect(await inkPixels(page, sheet)).toBe(0);

  const fromSticker = await middleOnPage(sheet, sticker);
  const [across] = await iPad.addStrokes(pageId, [
    { samples: line(fromSticker, { x: 500, y: 640 }), tool: Tool.MONOLINE, size: 12 },
  ]);
  await expectOnAnotherDevice.poll(() => inkPixels(page, sheet)).toBeGreaterThan(200);
  expect(await inkPixels(page, sticker)).toBeGreaterThan(20);
  await saveScreenshot(page, testInfo, "ink-from-another-device");

  await zoomAndMoveAround(page, sticker);
  await expect.poll(() => inkPixels(page, sticker)).toBeGreaterThan(20);

  await iPad.eraseStrokes([across ?? ""]);
  await expectOnAnotherDevice.poll(() => inkPixels(page, sheet)).toBe(0);

  await iPad.addStrokes(pageId, [
    { samples: line({ x: 500, y: 200 }, fromSticker), tool: Tool.MONOLINE, size: 12 },
  ]);
  await expectOnAnotherDevice.poll(() => inkPixels(page, sheet)).toBeGreaterThan(200);
  await page.reload();
  await upToDate(page);
  await openSpace(page, space);
  await taskRow(page, party).click();
  await expect.poll(() => inkPixels(page, sheet)).toBeGreaterThan(200);
});

test("lifts a sticker held over the ink written after it, and keeps it there once moved", async ({
  page,
}, testInfo) => {
  const sent = framesSentBy(page);
  await openSpaceOfItsOwn(page);
  const party = await addTask(page, `Party ${Date.now()}`);
  await taskRow(page, party).click();
  const cake = `Cake ${Date.now()}`;
  await addUnderOpenTask(page, party, cake);
  const sticker = stickerOf(page, cake);
  await expect(sticker).toBeVisible();
  const sheet = sheetOf(page, party);
  const pageId = await lastInkPulled(sent);
  const iPad = await inkDevice(page);
  const fromSticker = await middleOnPage(sheet, sticker);
  await iPad.addStrokes(pageId, [
    { samples: line(fromSticker, { x: 500, y: 640 }), tool: Tool.MONOLINE, size: 12 },
  ]);
  await expectOnAnotherDevice.poll(() => inkPixels(page, sticker)).toBeGreaterThan(20);
  const title = sticker.getByText(cake);
  expect(await inkPixels(page, title)).toBeGreaterThan(0);

  const box = await boxOf(sticker);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2, { steps: 8 });
  await expect.poll(() => inkPixels(page, title)).toBe(0);
  await page.mouse.up();

  await saved(page);
  await expect.poll(() => inkPixels(page, sticker)).toBe(0);
  expect(await inkPixels(page, sheet)).toBeGreaterThan(200);
  await saveScreenshot(page, testInfo, "sticker-moved-over-ink");
});

test(
  "zooms a page holding hundreds of strokes",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const sent = framesSentBy(page);
    await openSpaceOfItsOwn(page);
    const title = await addTask(page);
    await taskRow(page, title).click();
    const under = `Write it up ${Date.now()}`;
    await addUnderOpenTask(page, title, under);
    await saved(page);
    const sheet = sheetOf(page, title);
    const pageId = await lastInkPulled(sent);
    const iPad = await inkDevice(page);

    await iPad.addStrokes(pageId, handwriting(a4Portrait, 300));
    await expectOnAnotherDevice.poll(() => inkPixels(page, sheet)).toBeGreaterThan(2000);
    await saveScreenshot(page, testInfo, "ink-handwriting");

    const box = await boxOf(sheet);
    await page.mouse.move(box.x + box.width / 3, box.y + box.height / 4);
    await page.keyboard.down("Control");
    for (let step = 0; step < 6; step++) await page.mouse.wheel(0, -100);
    await page.keyboard.up("Control");
    await expect.poll(() => inkPixels(page, sheet)).toBeGreaterThan(2000);
    await saveScreenshot(page, testInfo, "ink-handwriting-zoomed");
  },
);

test("writes with a pen from its first touch, in the ink chosen at the page's foot, and erases with it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "A phone shows ink but doesn't write it.");
  await openSpaceOfItsOwn(page);
  const party = await addTask(page, `Party ${Date.now()}`);
  await taskRow(page, party).click();
  const sheet = sheetOf(page, party);
  await lyingStill(sheet);
  const palette = page.getByRole("toolbar", { name: "Ink" });
  await expect(palette).toBeHidden();
  await saveScreenshot(page, testInfo, "page-before-a-pen");
  const [black, blue, red] = inkColours;
  const pen = await penOn(page);

  await pen.draw(await across(page, sheet, 0.55));
  await expect(palette).toBeVisible();
  expect((await sceneOn(page))?.strokes).toEqual([
    expect.objectContaining({
      input: "stylus",
      brush: { tool: "pen", colour: black.colour, size: expect.closeTo(1.4, 5) },
    }),
  ]);

  const abovePalette = await above(page, sheet, palette);
  await palette.getByRole("button", { name: "Blue ink" }).click();
  await pen.draw(await across(page, sheet, 0.65));
  await expect.poll(() => inkPixels(page, abovePalette, blue.colour)).toBeGreaterThan(50);
  expect((await sceneOn(page))?.strokes.map(({ brush }) => brush.colour)).toEqual([
    black.colour,
    blue.colour,
  ]);
  await saved(page);
  await saveScreenshot(page, testInfo, "pen-on-the-web");

  await pen.draw([await middleOf(palette.getByRole("button", { name: "Even line" }))]);
  await pen.draw(await across(page, sheet, 0.6));
  expect((await sceneOn(page))?.strokes.map(({ brush }) => brush)).toEqual([
    expect.objectContaining({ tool: "pen" }),
    expect.objectContaining({ tool: "pen" }),
    expect.objectContaining({ tool: "monoline", colour: blue.colour }),
  ]);

  await palette.getByRole("button", { name: "Eraser" }).click();
  await pen.draw(await down(page, sheet, 0.5));
  await expect.poll(async () => (await sceneOn(page))?.strokes.length).toBe(0);
  await expect.poll(() => inkPixels(page, abovePalette, blue.colour)).toBe(0);

  await palette.getByRole("button", { name: "Red ink" }).click();
  await pen.draw(await across(page, sheet, 0.6));
  expect((await sceneOn(page))?.strokes.map(({ brush }) => brush)).toEqual([
    expect.objectContaining({ tool: "pen", colour: red.colour }),
  ]);
});

test("leaves a pen on a phone's page to move it, with no tools for ink", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone doesn't write.");
  await openSpaceOfItsOwn(page);
  const party = await addTask(page, `Party ${Date.now()}`);
  await taskRow(page, party).click();
  const sheet = sheetOf(page, party);
  await lyingStill(sheet);
  const pen = await penOn(page);

  await pen.draw(await down(page, sheet, 0.5));
  expect((await sceneOn(page))?.strokes).toEqual([]);
  await expect(page.getByRole("toolbar", { name: "Ink" })).toBeHidden();
  await saveScreenshot(page, testInfo, "pen-on-a-phone");
});

function sceneOn(page: Page) {
  return page.evaluate(() => window.foyerTest?.scene?.());
}

async function across(page: Page, sheet: Locator, down: number): Promise<Point[]> {
  const shown = await shownOf(page, sheet);
  return Array.from({ length: 20 }, (_, step) => ({
    x: shown.x + shown.width * (0.3 + (0.4 * step) / 19),
    y: shown.y + shown.height * down,
  }));
}

async function down(page: Page, sheet: Locator, along: number): Promise<Point[]> {
  const shown = await shownOf(page, sheet);
  return Array.from({ length: 20 }, (_, step) => ({
    x: shown.x + shown.width * along,
    y: shown.y + shown.height * (0.45 + (0.3 * step) / 19),
  }));
}

async function middleOf(locator: Locator): Promise<Point> {
  const box = await boxOf(locator);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function above(page: Page, sheet: Locator, palette: Locator) {
  const shown = await shownOf(page, sheet);
  const { y } = await boxOf(palette);
  return { ...shown, height: y - shown.y };
}

async function shownOf(page: Page, sheet: Locator) {
  const box = await boxOf(sheet);
  const screen = page.viewportSize() ?? { width: box.x + box.width, height: box.y + box.height };
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const right = Math.min(screen.width, box.x + box.width);
  const bottom = Math.min(screen.height, box.y + box.height);
  return { x, y, width: right - x, height: bottom - y };
}

function sheetOf(page: Page, title: string): Locator {
  return itemPage(page, title);
}

async function middleOnPage(sheet: Locator, of: Locator): Promise<Point> {
  const desk = await boxOf(sheet);
  const box = await boxOf(of);
  const at = { x: box.x - desk.x + box.width / 2, y: box.y - desk.y + box.height / 2 };
  return pointOnPage(openingCamera(desk, a4Portrait, "width"), at);
}

async function zoomAndMoveAround(page: Page, around: Locator) {
  const box = await boxOf(around);
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(middle.x, middle.y);
  await page.keyboard.down("Control");
  for (let step = 0; step < 3; step++) await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  const zoomed = await boxOf(around);
  const below = { x: zoomed.x + zoomed.width / 2, y: zoomed.y + zoomed.height + 40 };
  await page.mouse.move(below.x, below.y);
  await page.mouse.down();
  await page.mouse.move(below.x + 40, below.y + 30, { steps: 8 });
  await page.mouse.up();
}
