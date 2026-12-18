import { expect, type Page, type TestInfo, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import {
  columnInView,
  dayLabel,
  dayPage,
  describeWeekday,
  isInColumn,
  layPaper,
  openDayInWeek,
  openWeek,
  show,
  tapInDay,
} from "./calendar-pages";
import { onPhone, openCard } from "./moving";
import { saveScreenshot } from "./screenshot";
import { housemate, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  closeItem,
  createSpaceOfItsOwn,
  drag,
  itemGone,
  itemLayer,
  lyingStill,
  openApp,
  openDetails,
  openSpaceOfItsOwn,
  stickerOf,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

function weeksAhead(testInfo: TestInfo): number {
  return testInfo.project.name === "ipad" ? 3 : 4;
}

async function openCalendar(page: Page, email?: string) {
  await signIn(page, email);
  await upToDate(page);
  await openCard(page, "Calendar");
}

async function openCalendarWithSpaceOfItsOwn(page: Page): Promise<string> {
  await openApp(page);
  const space = await createSpaceOfItsOwn(page);
  await openCard(page, "Calendar");
  return space;
}

async function addTaskToDay(
  page: Page,
  day: string,
  down: number,
  space: string,
  across?: number,
): Promise<string> {
  const title = `Pick up the parcel ${Date.now()}`;
  await tapInDay(page, day, down, across);
  await expect(page.getByText(`Add to ${day}`)).toBeVisible();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("checkbox", { name: `In ${space}` }).click();
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(stickerOf(page, title)).toBeVisible();
  await saved(page);
  return title;
}

async function deleteTask(page: Page, title: string) {
  await stickerOf(page, title).click();
  await openDetails(page, title);
  await page.getByRole("button", { name: "Delete task" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await itemGone(page, title);
  await expect(stickerOf(page, title)).toBeHidden();
}

test("adds a task to a day where it was tapped, at the time tapped, which shows on its week and day pages and in its month's count on another device", async ({
  page,
}, testInfo) => {
  const weeks = weeksAhead(testInfo);
  const space = await openCalendarWithSpaceOfItsOwn(page);
  await openWeek(page, weeks);
  const wednesday = await describeWeekday(page, weeks, 2);

  await tapInDay(page, wednesday, 4);
  await expect(page.getByText(new RegExp(`^Add to ${wednesday} at `))).toBeVisible();
  await saveScreenshot(page, testInfo, "add-to-day");
  await page.getByRole("button", { name: "Close" }).click();
  const title = await addTaskToDay(page, wednesday, 4, space);
  expect(await isInColumn(page, stickerOf(page, title), wednesday)).toBe(true);
  await saveScreenshot(page, testInfo, "added-to-day-week");

  const other = await page.context().newPage();
  await openCalendar(other);
  await openWeek(other, weeks);
  await expect(stickerOf(other, title)).toBeVisible();
  expect(await isInColumn(other, stickerOf(other, title), wednesday)).toBe(true);
  await columnInView(other, wednesday);
  await dayLabel(other, wednesday).click();
  if (onPhone(other)) await layPaper(other, "Day page");
  await expect(dayPage(other, wednesday)).toBeVisible();
  await expect(stickerOf(other, title)).toBeVisible();
  await show(other, "Month");
  await expect(dayLabel(other, wednesday)).toHaveAccessibleName(/, \d+ tasks?\b/);
  await saveScreenshot(other, testInfo, "added-to-day-month");

  await deleteTask(page, title);
  await show(other, "Week");
  await expectOnAnotherDevice(stickerOf(other, title)).toBeHidden();
});

test("moves a sticker on a week page down its own day without asking, changing its time", async ({
  page,
}, testInfo) => {
  const weeks = weeksAhead(testInfo);
  const space = await openCalendarWithSpaceOfItsOwn(page);
  await openWeek(page, weeks);
  const wednesday = await describeWeekday(page, weeks, 2);
  const title = await addTaskToDay(page, wednesday, 6, space);
  const sticker = stickerOf(page, title);
  await lyingStill(sticker);
  const before = await boxOf(sticker);
  const named = (await sticker.getAttribute("aria-label")) ?? "";

  await drag(page, sticker, { x: 0, y: before.height * 3 });

  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(sticker).not.toHaveAttribute("aria-label", named);
  await lyingStill(sticker);
  const after = await boxOf(sticker);
  expect(after.x).toBeCloseTo(before.x, 0);
  expect(after.y).toBeGreaterThan(before.y + before.height * 2);
  expect(await isInColumn(page, sticker, wednesday)).toBe(true);
  await saved(page);

  await deleteTask(page, title);
});

test("ticks a task on the calendar, which shows as done on its other pages and devices", async ({
  page,
}, testInfo) => {
  const weeks = weeksAhead(testInfo);
  const space = await openCalendarWithSpaceOfItsOwn(page);
  await openWeek(page, weeks);
  const wednesday = await describeWeekday(page, weeks, 2);
  const title = await addTaskToDay(page, wednesday, 2, space);
  const done = (on: Page) => on.getByRole("checkbox", { name: `Done: ${title}` });

  await done(page).click();

  await expect(done(page)).toBeChecked();
  const other = await page.context().newPage();
  await openCalendar(other);
  await openDayInWeek(other, weeks, 2);
  await expectOnAnotherDevice(done(other)).toBeChecked();
  await done(other).click();
  await expectOnAnotherDevice(done(page)).not.toBeChecked();

  await deleteTask(page, title);
});

const rightOfStickers = 0.9;

test("opens a task whose checkbox lies under another task's sticker when its edge is tapped, rather than ticking it", async ({
  page,
}, testInfo) => {
  const weeks = weeksAhead(testInfo);
  const space = await openCalendarWithSpaceOfItsOwn(page);
  await openWeek(page, weeks);
  const wednesday = await describeWeekday(page, weeks, 2);
  const under = await addTaskToDay(page, wednesday, 5, space);
  const above = await addTaskToDay(page, wednesday, 5, space, rightOfStickers);
  const done = (title: string) => page.getByRole("checkbox", { name: `Done: ${title}` });
  await lyingStill(stickerOf(page, above));

  await expect(done(under)).toHaveCount(0);
  await expect(done(above)).toBeVisible();
  const edge = await boxOf(stickerOf(page, under));
  const covering = await boxOf(stickerOf(page, above));
  await saveScreenshot(page, testInfo, "task-under-task");
  await page.mouse.click((edge.x + covering.x) / 2, edge.y + edge.height / 2);

  await expect(itemLayer(page, under)).toBeVisible();
  const doneInLayer = itemLayer(page, under).getByRole("checkbox", { name: `Done: ${under}` });
  await expect(doneInLayer).not.toBeChecked();
  await doneInLayer.click();
  await expect(doneInLayer).toBeChecked();
  await closeItem(page, under);
  await expect(stickerOf(page, under)).toHaveAccessibleName(/, done\b/);
  await done(above).click();
  await expect(done(above)).toBeChecked();

  await deleteTask(page, above);
  await deleteTask(page, under);
});

test("gives an open task without a date the day tapped", async ({ page }, testInfo) => {
  const weeks = weeksAhead(testInfo);
  await openSpaceOfItsOwn(page);
  const title = await addTask(page);
  await openCard(page, "Calendar");
  await openWeek(page, weeks);
  const wednesday = await describeWeekday(page, weeks, 2);

  await tapInDay(page, wednesday, 3);
  await page.getByRole("button", { name: `Put “${title}” on this day` }).click();

  await expect(stickerOf(page, title)).toBeVisible();
  expect(await isInColumn(page, stickerOf(page, title), wednesday)).toBe(true);
  await saveScreenshot(page, testInfo, "undated-task-given-a-day");

  await deleteTask(page, title);
});

test(
  "shows another member a task they can't see as a hidden sticker on its day",
  { tag: oneViewport },
  async ({ page, browser }, testInfo) => {
    const weeks = weeksAhead(testInfo);
    const theirs = await (await browser.newContext({ ...testInfo.project.use })).newPage();
    await openCalendar(theirs, housemate);
    await openWeek(theirs, weeks);
    const wednesday = await describeWeekday(theirs, weeks, 2);
    const hidden = theirs.getByRole("button", { name: "Task, hidden" });
    const before = await hidden.count();

    const space = await openCalendarWithSpaceOfItsOwn(page);
    await openWeek(page, weeks);
    const title = await addTaskToDay(page, wednesday, 10, space);

    await expectOnAnotherDevice(hidden).toHaveCount(before + 1);
    await expect(theirs.getByRole("button", { name: `Task: ${title}` })).toHaveCount(0);
    expect(await isInColumn(theirs, hidden.last(), wednesday)).toBe(true);
    await saveScreenshot(theirs, testInfo, "hidden-on-day");

    await deleteTask(page, title);
    await expectOnAnotherDevice(hidden).toHaveCount(before);
  },
);
