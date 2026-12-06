import {
  a2Landscape,
  addDays,
  type Box,
  calendarLayout,
  calendarStickerSize,
  encodeSamples,
  type StrokeSamples,
  spotInDay,
  strokeBounds,
  weekPageId,
} from "@foyer/shared";
import { expect, type Page, type TestInfo, test } from "@playwright/test";
import type { Scene } from "../src/page/scene";
import { openWeek } from "./calendar-pages";
import { type CheckStroke, framesSentBy, inkDevice } from "./ink";
import { openCard } from "./moving";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import { addTask, bundleBuildTimeout, openSpace, openSpaceOfItsOwn, stickerOf } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 120_000);
});

function weeksAhead(testInfo: TestInfo): number {
  return testInfo.project.name === "ipad" ? 11 : 12;
}

test("places a task dated on a day with scribbles around them, and on a day full of ink as without ink", async ({
  page,
}, testInfo) => {
  const sent = framesSentBy(page);
  const space = await openSpaceOfItsOwn(page);
  const weeks = weeksAhead(testInfo);
  const monday = await mondayAhead(page, weeks);
  const [scribbled, inked] = [addDays(monday, 2), addDays(monday, 3)];
  const weekPage = weekPageId(monday);
  await dateTask(page, await addTask(page, `Book the plumber ${Date.now()}`), monday);

  await openCard(page, "Calendar");
  await openWeek(page, weeks);
  await expect.poll(() => lastInkPulled(sent())).toBe(weekPage);
  const notes = scribblesAtTheTop(areaOf(weekPage, scribbled));
  const filling = inkFilling(areaOf(weekPage, inked));
  await (await inkDevice(page)).addStrokes(weekPage, [...notes, ...filling]);
  await expect
    .poll(async () => (await sceneOn(page))?.strokes.length)
    .toBe(notes.length + filling.length);

  await openSpace(page, space);
  const besideNotes = await addTask(page, `Call the school ${Date.now()}`);
  await dateTask(page, besideNotes, scribbled);
  const onInk = await addTask(page, `Water the plants ${Date.now()}`);
  await dateTask(page, onInk, inked);
  await openCard(page, "Calendar");
  await expect(stickerOf(page, besideNotes)).toBeVisible();
  await expect(stickerOf(page, onInk)).toBeVisible();

  let stickers: Scene["stickers"] = [];
  const placedOn = (date: string) => {
    const area = areaOf(weekPage, date);
    return stickers.filter(({ x }) => x >= area.x && x < area.x + area.width);
  };
  await expect
    .poll(async () => {
      stickers = (await sceneOn(page))?.stickers ?? [];
      return [placedOn(scribbled).length, placedOn(inked).length];
    })
    .toEqual([1, 1]);
  const boxes = (strokes: CheckStroke[]) =>
    strokes.map(({ samples, size = 1.4 }) =>
      strokeBounds({ size, samples: encodeSamples(samples) }),
    );
  const [besideAt] = placedOn(scribbled);
  const [onInkAt] = placedOn(inked);

  expect(besideAt).toMatchObject(
    near(spotInDay(weekPage, a2Landscape, scribbled, [], boxes(notes))),
  );
  expect(boxes(notes).some((box) => covers(besideAt, box))).toBe(false);
  expect(onInkAt).toMatchObject(near(spotInDay(weekPage, a2Landscape, inked, [])));
  await saveScreenshot(page, testInfo, "stickers-around-ink");
});

function mondayAhead(page: Page, weeks: number): Promise<string> {
  return page.evaluate((ahead) => {
    const now = new Date();
    const monday = now.getDate() - ((now.getDay() + 6) % 7) + 7 * ahead;
    const date = new Date(now.getFullYear(), now.getMonth(), monday);
    const two = (value: number) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  }, weeks);
}

async function dateTask(page: Page, title: string, date: string) {
  await stickerOf(page, title).click();
  await page.getByLabel("Date").fill(date);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await page.getByRole("button", { name: "Close" }).click();
  await saved(page);
}

function lastInkPulled(sent: ReturnType<ReturnType<typeof framesSentBy>>): string {
  const pull = sent.findLast(({ case: kind, value }) => kind === "pull" && value.pageId);
  return pull?.case === "pull" ? pull.value.pageId : "";
}

function areaOf(pageId: string, date: string): Box {
  const area = calendarLayout(pageId, a2Landscape)?.days.find((day) => day.date === date);
  if (!area) throw new Error(`${date} isn't on ${pageId}`);
  return area.stickers;
}

function scribblesAtTheTop(area: Box): CheckStroke[] {
  return [0, 1, 2].map((row) => ({
    samples: wavy({ x: area.x + 14, y: area.y + 18 + row * 22 }, 150 - row * 30, 5),
  }));
}

function inkFilling(area: Box): CheckStroke[] {
  const rows = Math.floor(area.height / 22);
  return Array.from({ length: rows }, (_, row) => ({
    samples: wavy({ x: area.x + 4, y: area.y + 8 + row * 22 }, area.width - 8, 6),
    size: 2,
  }));
}

function wavy(from: { x: number; y: number }, width: number, height: number): StrokeSamples {
  const count = Math.max(Math.round(width / 3), 2);
  const steps = Array.from({ length: count }, (_, index) => index / (count - 1));
  return {
    x: steps.map((step) => from.x + step * width),
    y: steps.map((step) => from.y + Math.sin(step * width * 0.35) * height),
    time: steps.map((step) => Math.round(step * count * 8)),
  };
}

function near(spot: { x: number; y: number }) {
  return { x: expect.closeTo(spot.x, 2), y: expect.closeTo(spot.y, 2) };
}

function covers(sticker: { x: number; y: number } | undefined, ink: Box): boolean {
  if (!sticker) return false;
  const { width, height } = calendarStickerSize;
  return (
    sticker.x < ink.x + ink.width &&
    ink.x < sticker.x + width &&
    sticker.y < ink.y + ink.height &&
    ink.y < sticker.y + height
  );
}

function sceneOn(page: Page) {
  return page.evaluate(() => window.foyerTest?.scene?.());
}
