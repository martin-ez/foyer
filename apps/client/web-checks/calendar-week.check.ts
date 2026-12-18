import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { encodeSamples, type StrokeSamples, strokeFixtureOf } from "@foyer/shared";
import { Input, StrokeSchema, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import {
  columnInView,
  dayLabel,
  dayPage,
  describeHourInBrowser,
  describeWeekday,
  openDayInWeek,
  openToday,
  openWeek,
  restingBoxOf,
  show,
  weekdayDateInBrowser,
} from "./calendar-pages";
import { inkColour, inkDevice, inkPixels, line } from "./ink";
import { onPhone, openCard } from "./moving";
import { describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addDatedTask,
  addTask,
  boxOf,
  bundleBuildTimeout,
  chooseRepeat,
  closeItem,
  drag,
  itemGone,
  openSpaceOfItsOwn,
  openTaskDetails,
  pickTaskWhen,
  sameMemberOnAnotherDevice,
  stickerOf,
} from "./tasks";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 90_000);
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
});

test("shows each day's ink in its column of the week as it's written, and puts a stroke written wholly within a column on its day", async ({
  page,
}, testInfo) => {
  const weeks = testInfo.project.name === "ipad" ? 44 : 45;
  const wednesday = await dayIdOf(page, weeks, 2);
  const iPad = await inkDevice(page);
  await iPad.makeCalendarPage(wednesday);
  await iPad.addStrokes(wednesday, [
    { samples: line({ x: 40, y: 300 }, { x: 500, y: 300 }), tool: Tool.MONOLINE, size: 12 },
  ]);

  await openWeek(page, weeks);
  await columnInView(page, await describeWeekday(page, weeks, 2));
  const week = page.getByLabel(await describeWeekInBrowser(page, weeks), { exact: true });
  await expect.poll(() => inkPixels(page, week)).toBeGreaterThan(20);
  const onWednesday = await inkPixels(page, week);
  await iPad.addStrokes(wednesday, [
    { samples: line({ x: 40, y: 400 }, { x: 500, y: 400 }), tool: Tool.MONOLINE, size: 12 },
  ]);
  await expect.poll(() => inkPixels(page, week)).toBeGreaterThan(onWednesday + 20);

  const fixture: unknown = strokeFixtureOf([
    stroke(line({ x: 870, y: 300 }, { x: 1080, y: 420 }), 0),
    stroke(line({ x: 300, y: 600 }, { x: 700, y: 600 }), 1_000),
  ]);
  const added = await page.evaluate((json) => window.foyerTest?.addStrokes?.(json), fixture);
  const [onThursday, onWeek] = added ?? [];
  await expect
    .poll(async () => (await sceneOn(page))?.strokes.map(({ id }) => id))
    .toEqual([onWeek]);
  await saved(page);
  await saveScreenshot(page, testInfo, "week-days-ink");

  await page.reload();
  await upToDate(page);
  const thursday = await openDayInWeek(page, weeks, 3);
  await expect(dayPage(page, thursday)).toBeVisible();
  await expect
    .poll(async () => (await sceneOn(page))?.strokes)
    .toEqual([
      expect.objectContaining({
        id: onThursday,
        bounds: { x: 30, y: 300, width: 210, height: 120 },
      }),
    ]);
});

test("moves a task's sticker to another day of the week once asked, and puts it back when told to", async ({
  page,
}, testInfo) => {
  const weeks = testInfo.project.name === "ipad" ? 40 : 41;
  await openSpaceOfItsOwn(page);
  const date = await weekdayDateInBrowser(page, weeks, 1);
  const title = await addDatedTask(page, date, { title: `Bins out ${Date.now()}`, time: "09:00" });
  await openCard(page, "Calendar");
  await openWeek(page, weeks);
  const tuesday = await describeWeekday(page, weeks, 1);
  const wednesday = await describeWeekday(page, weeks, 2);
  await columnInView(page, tuesday);
  const sticker = stickerOf(page, title);
  const from = await restingBoxOf(page, sticker);
  const across =
    (await restingBoxOf(page, dayLabel(page, wednesday))).x -
    (await restingBoxOf(page, dayLabel(page, tuesday))).x;
  const question = page.getByRole("dialog", { name: new RegExp(`^Move “${title}” to `) });

  await drag(page, sticker, { x: across, y: 0 });
  await expect(question).toContainText("It's on ");
  expect((await boxOf(sticker)).x - from.x).toBeGreaterThan(across / 2);
  await saveScreenshot(page, testInfo, "week-sticker-asked-to-move");
  await question.getByRole("button", { name: "Put it back" }).click();
  await expect(question).toBeHidden();
  expect((await restingBoxOf(page, sticker)).x).toBeCloseTo(from.x, 0);

  await drag(page, sticker, { x: across, y: 0 });
  await question.getByRole("button", { name: "Move it" }).click();
  await expect(question).toBeHidden();
  expect((await restingBoxOf(page, sticker)).x - from.x).toBeCloseTo(across, 0);
  await saved(page);
  await saveScreenshot(page, testInfo, "week-sticker-moved");

  await page.reload();
  await upToDate(page);
  await openDayInWeek(page, weeks, 2);
  await expect(
    dayPage(page, wednesday).getByRole("button", { name: new RegExp(title) }),
  ).toBeVisible();
});

test("closes the question about moving a task's sticker to another day once the task is deleted on another device", async ({
  page,
}, testInfo) => {
  const weeks = testInfo.project.name === "ipad" ? 46 : 47;
  const space = await openSpaceOfItsOwn(page);
  const date = await weekdayDateInBrowser(page, weeks, 1);
  const title = await addDatedTask(page, date, { title: `Bins out ${Date.now()}`, time: "09:00" });
  const other = await sameMemberOnAnotherDevice(page, space);
  await openCard(page, "Calendar");
  await openWeek(page, weeks);
  const tuesday = await describeWeekday(page, weeks, 1);
  const wednesday = await describeWeekday(page, weeks, 2);
  await columnInView(page, tuesday);
  const sticker = stickerOf(page, title);
  const across =
    (await restingBoxOf(page, dayLabel(page, wednesday))).x -
    (await restingBoxOf(page, dayLabel(page, tuesday))).x;
  const question = page.getByRole("dialog", { name: new RegExp(`^Move “${title}” to `) });

  await drag(page, sticker, { x: across, y: 0 });
  await expect(question).toBeVisible();
  await openTaskDetails(other, title);
  await other.getByRole("button", { name: "Delete task" }).click();
  await other.getByRole("button", { name: "Delete", exact: true }).click();
  await itemGone(other, title);

  await expectOnAnotherDevice(question).toBeHidden();
  await expect(sticker).toBeHidden();
});

test("leaves a repeating task's sticker done on the day it was ticked when it's dragged to another day", async ({
  page,
}, testInfo) => {
  const weeks = testInfo.project.name === "ipad" ? 48 : 49;
  await openSpaceOfItsOwn(page);
  const date = await weekdayDateInBrowser(page, weeks, 1);
  const title = await addTask(page, `Bins out ${Date.now()}`);
  await openTaskDetails(page, title);
  await pickTaskWhen(page, date, "09:00");
  await chooseRepeat(page, "Every week on Tuesday");
  await page.getByRole("button", { name: "Save" }).click();
  await closeItem(page, title);
  await saved(page);
  await openCard(page, "Calendar");
  await openWeek(page, weeks);
  const tuesday = await describeWeekday(page, weeks, 1);
  const wednesday = await describeWeekday(page, weeks, 2);
  await columnInView(page, tuesday);
  const done = page.getByRole("checkbox", { name: `Done: ${title}` });
  await done.click();
  await expect(done).toBeChecked();
  await saved(page);
  const sticker = stickerOf(page, title);
  const from = await restingBoxOf(page, sticker);
  const across =
    (await restingBoxOf(page, dayLabel(page, wednesday))).x -
    (await restingBoxOf(page, dayLabel(page, tuesday))).x;

  await drag(page, sticker, { x: across, y: 0 });

  expect((await restingBoxOf(page, sticker)).x).toBeCloseTo(from.x, 0);
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(done).toBeChecked();
});

test(
  "shows the whole week on a wide screen, with the hours beside it",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    await openWeek(page, 1);
    const week = page.getByLabel(await describeWeekInBrowser(page, 1), { exact: true });
    for (let weekday = 0; weekday < 7; weekday += 1) {
      const day = await describeWeekday(page, 1, weekday);
      await expect(dayLabel(page, day)).toBeInViewport({ ratio: 0.9 });
    }
    const seven = await describeHourInBrowser(page, 7 * 60);
    await expect(week.getByText(seven, { exact: true })).toBeInViewport({ ratio: 0.9 });
    await expect(page.getByRole("button", { name: "New event" })).toBeHidden();
    await saveScreenshot(page, testInfo, "week-whole");
  },
);

test("opens the week on a phone at the list's day, and keeps the hours in view as the page moves along", async ({
  page,
}, testInfo) => {
  test.skip(!onPhone(page), "A wide screen shows the whole week.");
  await openToday(page);
  const toThursday = await page.evaluate(() => 7 - ((new Date().getDay() + 6) % 7) + 3);
  for (let step = 0; step < toThursday; step += 1) {
    await page.getByRole("button", { name: "Next day" }).click();
  }
  await show(page, "Week");
  const week = page.getByLabel(await describeWeekInBrowser(page, 1), { exact: true });
  const monday = dayLabel(page, await describeWeekday(page, 1, 0));
  const thursday = dayLabel(page, await describeWeekday(page, 1, 3));
  const sunday = await describeWeekday(page, 1, 6);
  const seven = week.getByText(await describeHourInBrowser(page, 7 * 60), { exact: true });

  await expect(thursday).toBeInViewport({ ratio: 0.9 });
  await expect(monday).not.toBeInViewport();
  await expect(seven).toBeInViewport({ ratio: 0.9 });
  await saveScreenshot(page, testInfo, "week-on-the-lists-day");

  await columnInView(page, sunday);
  await expect(thursday).not.toBeInViewport();
  await expect(seven).toBeInViewport({ ratio: 0.9 });
  await saveScreenshot(page, testInfo, "week-moved-along");
});

function sceneOn(page: Page) {
  return page.evaluate(() => window.foyerTest?.scene?.());
}

function stroke(samples: StrokeSamples, after: number) {
  return create(StrokeSchema, {
    drawnAt: timestampFromMs(Date.UTC(2026, 11, 8, 10) + after),
    input: Input.PENCIL,
    tool: Tool.MONOLINE,
    colour: inkColour,
    size: 12,
    samples: encodeSamples(samples),
  });
}

function dayIdOf(page: Page, weeksAhead: number, daysFromMonday: number): Promise<string> {
  return page.evaluate(
    ([ahead, day]) => {
      const now = new Date();
      const monday = now.getDate() - ((now.getDay() + 6) % 7);
      const date = new Date(now.getFullYear(), now.getMonth(), monday + 7 * ahead + day);
      const pad = (value: number) => String(value).padStart(2, "0");
      return `day:${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    },
    [weeksAhead, daysFromMonday] as const,
  );
}
