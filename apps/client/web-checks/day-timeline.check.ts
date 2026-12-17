import { expect, type Page, type TestInfo, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import {
  dayPage,
  describeTimeInBrowser,
  doubleTapOnTimeline,
  openDayInWeek,
  show,
  stickWith,
  tapOnTimeline,
  toHead,
  toHour,
} from "./calendar-pages";
import { openCard } from "./moving";
import { blankSticker } from "./notes";
import { describeDayInBrowser, describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  bundleBuildTimeout,
  closeItem,
  drag,
  itemGone,
  openDetails,
  openSpace,
  openSpaceOfItsOwn,
  openTaskDetails,
  stickerOf,
  taskRow,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 120_000);
});

function weeksAhead(testInfo: TestInfo): number {
  return testInfo.project.name === "ipad" ? 7 : 8;
}

async function openTheDayOnAnotherDevice(page: Page, weeks: number): Promise<Page> {
  const other = await page.context().newPage();
  await signIn(other);
  await upToDate(other);
  await openCard(other, "Calendar");
  await openDayInWeek(other, weeks, 2);
  return other;
}

test("sticks a task without a date on a day page's timeline where it's double tapped, moves it along, changing its time on every device, and the head takes its time and its sticker off", async ({
  page,
}, testInfo) => {
  const weeks = weeksAhead(testInfo);
  const space = await openSpaceOfItsOwn(page);
  const title = await addTask(page, `Water the plants ${Date.now()}`);
  await openCard(page, "Calendar");
  const day = await openDayInWeek(page, weeks, 2);
  const nine = await describeTimeInBrowser(page, 9 * 60);
  const two = await describeTimeInBrowser(page, 14 * 60);
  const four = await describeTimeInBrowser(page, 16 * 60);
  const timed = (on: Page, time: string) =>
    dayPage(on, day).getByRole("button", { name: `Task: ${title}, at ${time}` });

  await tapOnTimeline(page, day, 14 * 60);
  await expect(blankSticker(page)).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Text" })).toHaveCount(0);
  await doubleTapOnTimeline(page, day, 9 * 60);
  await saveScreenshot(page, testInfo, "day-page-blank-sticker");
  await stickWith(page, title, `${title}, in ${space}`);
  await expect(timed(page, nine)).toHaveText(`${nine} ${title}`);
  await saved(page);
  expect(await toHour(page, day, timed(page, nine), 9 * 60)).toBeCloseTo(0, 0);

  const other = await openTheDayOnAnotherDevice(page, weeks);
  await expect(timed(other, nine)).toBeVisible();

  await drag(page, timed(page, nine), {
    x: 0,
    y: await toHour(page, day, timed(page, nine), 14 * 60),
  });
  await expect(timed(page, two)).toBeVisible();
  expect(await toHour(page, day, timed(page, two), 14 * 60)).toBeCloseTo(0, 0);
  await expectOnAnotherDevice(timed(other, two)).toBeVisible();
  await expectOnAnotherDevice
    .poll(async () => toHour(other, day, timed(other, two), 14 * 60))
    .toBeCloseTo(0, 0);
  await saveScreenshot(other, testInfo, "task-on-timeline");

  await timed(page, two).click();
  await openDetails(page, title);
  await page.getByLabel("Time", { exact: true }).fill("4pm");
  await expect(page.getByText("A time is hours and minutes, as in 19:00.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await page.getByLabel("Time", { exact: true }).fill("16:00");
  await page.getByRole("button", { name: "Save" }).click();
  await closeItem(page, title);
  await expect(timed(page, four)).toBeVisible();
  await expect.poll(async () => toHour(page, day, timed(page, four), 16 * 60)).toBeCloseTo(0, 0);
  await expectOnAnotherDevice(timed(other, four)).toBeVisible();

  const sticker = stickerOf(page, title);
  await drag(page, sticker, { x: 0, y: await toHead(page, day, sticker) });
  await expect(sticker).toBeHidden();
  await expectOnAnotherDevice(stickerOf(other, title)).toBeHidden();
  await saveScreenshot(page, testInfo, "task-off-the-day");

  await openSpace(page, space);
  await openTaskDetails(page, title);
  await page.getByRole("button", { name: "Delete task" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await itemGone(page, title);
  await expect(taskRow(page, title)).toBeHidden();
});

test("draws the line of now across today as the minutes pass, between its first and last hours alone", {
  tag: oneViewport,
}, async ({ page }) => {
  const real = new Date();
  const monday = real.getDate() - ((real.getDay() + 6) % 7);
  const at = (hours: number, minutes: number, daysLater = 0) =>
    new Date(real.getFullYear(), real.getMonth(), monday + daysLater, hours, minutes);
  await page.clock.install({ time: at(16, 55) });
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
  const day = await describeDayInBrowser(page, 0);
  const now = (on: string) => dayPage(page, on).getByRole("img", { name: /^Now, / });

  const fiveToFive = await describeTimeInBrowser(page, 16 * 60 + 55);
  await expect(now(day)).toHaveAccessibleName(`Now, ${fiveToFive}`);
  await page.clock.fastForward("01:00");
  const fourToFive = await describeTimeInBrowser(page, 16 * 60 + 56);
  await expect(now(day)).toHaveAccessibleName(`Now, ${fourToFive}`);

  await page.getByRole("button", { name: "Next day" }).click();
  await expect(dayPage(page, await describeDayInBrowser(page, 1))).toBeVisible();
  await expect(now(await describeDayInBrowser(page, 1))).toBeHidden();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(now(day)).toBeVisible();

  await page.clock.setSystemTime(at(22, 30));
  await page.clock.fastForward("01:00");
  await expect(now(day)).toBeHidden();

  await show(page, "Week");
  await page.clock.setSystemTime(at(7, 0, 1));
  await page.clock.fastForward("01:00");
  const week = page.getByLabel(await describeWeekInBrowser(page, 0), { exact: true });
  const oneMinutePastSeven = await describeTimeInBrowser(page, 7 * 60 + 1);
  await expect(week.getByRole("img", { name: `Now, ${oneMinutePastSeven}` })).toBeVisible();
});
