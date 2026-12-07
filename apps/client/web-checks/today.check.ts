import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { connectAtFakeGoogle, memberOfItsOwn } from "./google-calendar";
import { openCard } from "./moving";
import { describeDayInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn, todayMembers } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  bundleBuildTimeout,
  openSpaceOfItsOwn,
  sameMemberOnAnotherDevice,
  taskRow,
  todayInBrowser,
  viewTitle,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

async function addTaskForToday(page: Page, time = ""): Promise<string> {
  const title = await addTask(page);
  await taskRow(page, title).click();
  await page.getByLabel("Date").fill(await todayInBrowser(page));
  if (time) await page.getByLabel("Time", { exact: true }).fill(time);
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await saved(page);
  return title;
}

function todayTasks(page: Page) {
  return page.getByRole("list", { name: "Tasks" });
}

function tickBox(page: Page, list: string, title: string) {
  return page.getByRole("list", { name: list }).getByRole("checkbox", { name: `Done: ${title}` });
}

test("lists today's tasks, those with a time first, to open", async ({ page }, testInfo) => {
  await openSpaceOfItsOwn(page);
  const title = await addTaskForToday(page);
  const timed = await addTaskForToday(page, "07:00");

  await openCard(page, "Today");

  await expect(viewTitle(page)).toHaveText("Today");
  await expect(page.getByText(await describeDayInBrowser(page, 0), { exact: true })).toBeVisible();
  const tasks = todayTasks(page);
  await expect(tasks.getByRole("button", { name: title })).toBeVisible();
  await expect(tasks.getByRole("button", { name: timed })).toBeVisible();
  const rows = await tasks.getByRole("listitem").allInnerTexts();
  const at = (task: string) => rows.findIndex((row) => row.includes(task));
  expect(at(timed)).toBeLessThan(at(title));
  await saveScreenshot(page, testInfo, "today");

  await tasks.getByRole("button", { name: title }).click();
  await expect(page.getByLabel("Title")).toHaveValue(title);
  await page.getByRole("button", { name: "Close" }).click();
});

test("keeps a task ticked on Today crossed out until Today is left, ticked here or on another device", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  const here = await addTaskForToday(page);
  const there = await addTaskForToday(page);
  const other = await sameMemberOnAnotherDevice(page, space);
  await openCard(page, "Today");
  const tasks = todayTasks(page);

  await tickBox(page, "Tasks", here).click();

  await expect(tickBox(page, "Tasks", here)).toBeChecked();
  await expect(tasks.getByRole("button", { name: here })).toBeVisible();
  await saved(page);
  await saveScreenshot(page, testInfo, "today-ticked");

  await tickBox(page, "Tasks", here).click();
  await expect(tickBox(page, "Tasks", here)).not.toBeChecked();
  await tickBox(page, "Tasks", here).click();
  await expect(tickBox(page, "Tasks", here)).toBeChecked();

  await expectOnAnotherDevice(tickBox(other, space, there)).toBeVisible();
  await tickBox(other, space, there).click();
  await expectOnAnotherDevice(tickBox(page, "Tasks", there)).toBeChecked();
  await expect(tasks.getByRole("button", { name: there })).toBeVisible();
  await saved(page);

  await openCard(page, space);
  await openCard(page, "Today");

  await expect(viewTitle(page)).toHaveText("Today");
  await expect(tasks.getByRole("button", { name: here })).toBeHidden();
  await expect(tasks.getByRole("button", { name: there })).toBeHidden();
});

test("puts a repeating task ticked on Today back on today when it's unticked there", {
  tag: oneViewport,
}, async ({ page }) => {
  const space = await openSpaceOfItsOwn(page);
  const title = await addTask(page);
  await taskRow(page, title).click();
  await page.getByLabel("Date").fill(await todayInBrowser(page));
  await page.getByRole("radio", { name: "Weekly" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await saved(page);
  await openCard(page, "Today");

  await tickBox(page, "Tasks", title).click();
  await expect(tickBox(page, "Tasks", title)).toBeChecked();
  await saved(page);
  await tickBox(page, "Tasks", title).click();

  await expect(tickBox(page, "Tasks", title)).not.toBeChecked();
  await saved(page);
  await openCard(page, space);
  await openCard(page, "Today");
  await expect(tickBox(page, "Tasks", title)).not.toBeChecked();
});

test("says when today has nothing to do, shows today's event, and puts the one on now first", async ({
  page,
}, testInfo) => {
  await signIn(page, memberOfItsOwn(todayMembers, testInfo));
  await upToDate(page);
  await expect(page.getByText("Nothing to do today", { exact: true })).toBeVisible();
  await connectAtFakeGoogle(page, /^Continue as /);
  const title = `Dentist ${Date.now()}`;
  const today = await todayInBrowser(page);
  await page.getByRole("button", { name: "New event" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("checkbox", { name: "All day" }).click();
  await page.getByLabel("First day").fill(today);
  await page.getByLabel("Last day").fill(today);
  await page.getByRole("checkbox", { name: "In Personal" }).click();
  await page.getByRole("button", { name: "Add event" }).click();
  await saved(page);

  await openCard(page, "Today");

  const event = page.getByRole("button", { name: `Event: ${title}, Personal, All day` });
  await expect(event).toBeVisible();
  await saveScreenshot(page, testInfo, "today-event");
  await event.click();
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(title);
  await page.getByRole("button", { name: "Close" }).click();

  const onNow = `Piano ${Date.now()}`;
  await addEventOnNow(page, onNow);
  await openCard(page, "Today");

  await expect(page.getByRole("button", { name: `Event: ${onNow}, now, Personal` })).toBeVisible();
  await expect(page.getByRole("button", { name: `Event: ${title}` })).toBeHidden();
  await saveScreenshot(page, testInfo, "today-event-now");
});

async function addEventOnNow(page: Page, title: string) {
  const { starts, ends } = await page.evaluate(() => {
    const two = (value: number) => String(value).padStart(2, "0");
    const at = (minutes: number) => {
      const moment = new Date(Date.now() + minutes * 60_000);
      return {
        day: `${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`,
        time: `${two(moment.getHours())}:${two(moment.getMinutes())}`,
      };
    };
    return { starts: at(-5), ends: at(55) };
  });
  await openCard(page, "Calendar");
  await page.getByRole("button", { name: "New event" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("checkbox", { name: "All day" }).uncheck();
  await page.getByLabel("First day").fill(starts.day);
  await page.getByLabel("Starts at").fill(starts.time);
  await page.getByLabel("Last day").fill(ends.day);
  await page.getByLabel("Ends at").fill(ends.time);
  await page.getByRole("checkbox", { name: "In Personal" }).check();
  await page.getByRole("button", { name: "Add event" }).click();
  await saved(page);
}
