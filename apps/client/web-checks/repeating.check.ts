import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { openToday } from "./calendar-pages";
import { openCard } from "./moving";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import {
  addTask,
  bundleBuildTimeout,
  closeItem,
  openSpaceOfItsOwn,
  openTaskDetails,
  sameMemberOnAnotherDevice,
  taskRow,
  todayInBrowser,
} from "./tasks";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  space = await openSpaceOfItsOwn(page);
});

function addDays(date: string, days: number): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function weekdayOf(date: string): string {
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return names[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? "";
}

function shortDayInBrowser(page: Page, date: string): Promise<string> {
  return page.evaluate((day) => {
    const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
    const format = { weekday: "short", day: "numeric", month: "short" } as const;
    return new Intl.DateTimeFormat(undefined, format).format(new Date(year, month - 1, date));
  }, date);
}

/** The row of the task `title` in the space's list, with its date line. */
function rowOf(page: Page, title: string) {
  return page.getByRole("list", { name: space }).getByRole("listitem").filter({ hasText: title });
}

function tickBox(page: Page, title: string) {
  return page.getByRole("list", { name: space }).getByRole("checkbox", { name: `Done: ${title}` });
}

/** Shows Today, then the space's list again. */
async function leaveAndComeBack(page: Page) {
  await openToday(page);
  await openCard(page, space);
}

async function addWeeklyTask(page: Page, date: string): Promise<string> {
  const title = await openNewTask(page, date);
  await page.getByRole("radio", { name: "Weekly" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await closeItem(page, title);
  await saved(page);
  return title;
}

async function openNewTask(page: Page, date: string): Promise<string> {
  const title = await addTask(page);
  await openTaskDetails(page, title);
  await page.getByLabel("Date", { exact: true }).fill(date);
  return title;
}

test(
  "repeats a task weekly, moves it to its next date when ticked, and unticks it",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const today = await todayInBrowser(page);
    const nextWeek = addDays(today, 7);
    const title = await openNewTask(page, today);

    await page.getByRole("radio", { name: "Weekly" }).click();
    await expect(page.getByText(`Every week on ${weekdayOf(today)}`)).toBeVisible();
    await expect(page.getByRole("checkbox", { name: weekdayOf(today) })).toBeChecked();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
    await saved(page);

    const done = page.getByRole("checkbox", { name: "Done", exact: true });
    await done.click();

    await expect(page.getByLabel("Date", { exact: true })).toHaveValue(nextWeek);
    await expect(done).not.toBeChecked();
    const doneBefore = page.getByRole("list", { name: "Done before" });
    await expect(doneBefore.getByText(`${today}, ticked by`)).toBeVisible();
    await saved(page);
    await saveScreenshot(page, testInfo, "repeating-task-ticked");

    const other = await sameMemberOnAnotherDevice(page, space);
    const nextWeekSaid = `${await shortDayInBrowser(page, nextWeek)} · every week`;
    await expectOnAnotherDevice(rowOf(other, title)).toContainText(nextWeekSaid);
    await closeItem(page, title);
    await expect(tickBox(page, title)).toBeChecked();
    await expect(rowOf(page, title)).toContainText("Today · every week");
    await leaveAndComeBack(page);
    await expect(rowOf(page, title)).toContainText(nextWeekSaid);
    await saveScreenshot(page, testInfo, "repeating-row");
    await openTaskDetails(page, title);

    await doneBefore.getByRole("button", { name: `Untick ${today}` }).click();

    await expect(page.getByLabel("Date", { exact: true })).toHaveValue(today);
    await expect(doneBefore).toBeHidden();
    await expectOnAnotherDevice(rowOf(other, title)).toContainText("Today · every week");
  },
);

test(
  "keeps a repeating task ticked in its space's list crossed out on its day until the list is left, ticked here or on another device",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    const today = await todayInBrowser(page);
    const nextWeekSaid = `${await shortDayInBrowser(page, addDays(today, 7))} · every week`;
    const here = await addWeeklyTask(page, today);
    const there = await addWeeklyTask(page, today);
    const other = await sameMemberOnAnotherDevice(page, space);
    await expectOnAnotherDevice(tickBox(other, there)).toBeVisible();

    await tickBox(page, here).click();

    await expect(tickBox(page, here)).toBeChecked();
    await expect(rowOf(page, here)).toContainText("Today · every week");
    await expectOnAnotherDevice(tickBox(other, here)).toBeChecked();
    await expect(rowOf(other, here)).toContainText("Today · every week");
    await saved(page);
    await saveScreenshot(page, testInfo, "repeating-ticked-in-list");

    await tickBox(page, here).click();
    await expect(tickBox(page, here)).not.toBeChecked();
    await expect(rowOf(page, here)).toContainText("Today · every week");
    await saved(page);
    await tickBox(page, here).click();
    await expect(tickBox(page, here)).toBeChecked();

    await tickBox(other, there).click();
    await expectOnAnotherDevice(tickBox(page, there)).toBeChecked();
    await expect(rowOf(page, there)).toContainText("Today · every week");
    await saved(page);

    await leaveAndComeBack(page);

    await expect(tickBox(page, here)).not.toBeChecked();
    await expect(rowOf(page, here)).toContainText(nextWeekSaid);
    await expect(tickBox(page, there)).not.toBeChecked();
    await expect(rowOf(page, there)).toContainText(nextWeekSaid);
  },
);

test(
  "repeats a task from when it's done, skipping the days it was overdue",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const today = await todayInBrowser(page);
    await openNewTask(page, addDays(today, -10));

    await page.getByRole("radio", { name: "Daily" }).click();
    await page.getByLabel("Repeat every how many days").fill("3");
    await page.getByRole("radio", { name: "After it's done" }).click();
    await expect(page.getByText("Every 3 days after it's done")).toBeVisible();
    await saveScreenshot(page, testInfo, "repeat-picker");
    await page.getByRole("button", { name: "Save" }).click();
    await saved(page);

    await page.getByRole("checkbox", { name: "Done", exact: true }).click();

    await expect(page.getByLabel("Date", { exact: true })).toHaveValue(addDays(today, 3));
    await saved(page);
  },
);

test("chooses the days a task repeats on, moving its date to the first of them", {
  tag: oneViewport,
}, async ({ page }) => {
  const today = await todayInBrowser(page);
  const tomorrow = addDays(today, 1);
  const title = await openNewTask(page, today);
  const save = page.getByRole("button", { name: "Save" });
  await page.getByRole("radio", { name: "Weekly" }).click();

  await page.getByRole("checkbox", { name: weekdayOf(tomorrow) }).click();
  await page.getByRole("checkbox", { name: weekdayOf(today) }).click();

  await expect(page.getByText(`Every week on ${weekdayOf(tomorrow)}`)).toBeVisible();
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue(tomorrow);

  await page.getByRole("checkbox", { name: weekdayOf(tomorrow) }).click();

  await expect(page.getByText("Choose the days it repeats on.")).toBeVisible();
  await expect(save).toBeDisabled();

  const day = Number(tomorrow.slice(8));
  const place = ["first", "second", "third", "fourth", "fifth"][Math.ceil(day / 7) - 1];
  const weekdayInMonth = `on the ${place} ${weekdayOf(tomorrow)}`;
  await page.getByRole("radio", { name: "Monthly" }).click();
  await page.getByRole("radio", { name: weekdayInMonth }).click();

  await expect(page.getByText(`Every month ${weekdayInMonth}`)).toBeVisible();

  await page.getByRole("radio", { name: "After it's done" }).click();

  await expect(page.getByRole("radio", { name: weekdayInMonth })).toBeHidden();
  await expect(page.getByText("Every month after it's done")).toBeVisible();

  await page.getByRole("radio", { name: "On its schedule" }).click();

  await expect(page.getByText(`Every month on day ${day}`)).toBeVisible();
  await save.click();
  await closeItem(page, title);
  await expect(taskRow(page, title)).toContainText(
    `${await shortDayInBrowser(page, tomorrow)} · every month`,
  );
});

test("stops a task repeating, keeping its date", { tag: oneViewport }, async ({ page }) => {
  const today = await todayInBrowser(page);
  const title = await openNewTask(page, today);
  await page.getByRole("radio", { name: "Monthly" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await closeItem(page, title);
  await expect(taskRow(page, title)).toContainText("Today · every month");
  await openTaskDetails(page, title);

  await page.getByRole("radio", { name: "Never" }).click();
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page.getByRole("radio", { name: "Never" })).toBeChecked();
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue(today);
  await closeItem(page, title);
  await expect(taskRow(page, title)).toContainText("Today");
  await expect(taskRow(page, title)).not.toContainText("every");
  await saved(page);
});
