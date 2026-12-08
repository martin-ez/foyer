import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import {
  dayPage,
  describeTimeInBrowser,
  openToday,
  showUpcomingEvents,
  tapOnTimeline,
} from "./calendar-pages";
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

async function addTaskForToday(page: Page, time = "", days = 0): Promise<string> {
  const title = await addTask(page);
  await taskRow(page, title).click();
  await page.getByLabel("Date").fill(await dayAfterToday(page, days));
  if (time) await page.getByLabel("Time", { exact: true }).fill(time);
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await saved(page);
  return title;
}

async function dayAfterToday(page: Page, days: number): Promise<string> {
  const today = await todayInBrowser(page);
  const [year = 0, month = 1, day = 1] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function describeNearDay(page: Page, days: number): Promise<string> {
  return page.evaluate((offset) => {
    const now = new Date();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const parts = new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      day: "numeric",
      month: "long",
    }).formatToParts(day);
    const part = (type: string) => parts.find((found) => found.type === type)?.value;
    return `${part("weekday")} ${part("day")} ${part("month")}`;
  }, days);
}

function todayTasks(page: Page, day = "today") {
  return page.getByRole("list", { name: `Tasks for ${day}` });
}

function todayButton(page: Page) {
  return page.getByRole("button", { name: "Today", exact: true });
}

function tickBox(page: Page, list: string, title: string) {
  return page.getByRole("list", { name: list }).getByRole("checkbox", { name: `Done: ${title}` });
}

test("lists today's tasks, those with a time first, to open", async ({ page }, testInfo) => {
  await openSpaceOfItsOwn(page);
  const title = await addTaskForToday(page);
  const timed = await addTaskForToday(page, "07:00");

  await openToday(page);

  await expect(viewTitle(page)).toHaveText("Today");
  await expect(todayButton(page)).toBeHidden();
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

test("moves a day at a time with its arrows, listing that day's tasks, and Today comes back", async ({
  page,
}, testInfo) => {
  await openSpaceOfItsOwn(page);
  const today = await addTaskForToday(page);
  const tomorrow = await addTaskForToday(page, "10:00", 1);
  await openToday(page);
  const onPhone = testInfo.project.name === "phone";

  await page.getByRole("button", { name: "Next day" }).click();

  await expect(viewTitle(page)).toHaveText("Tomorrow");
  await expect(page.getByText(await describeNearDay(page, 1), { exact: true })).toBeVisible();
  if (onPhone) {
    await expect(dayPage(page, await describeDayInBrowser(page, 1))).toBeVisible();
  } else {
    const tasks = todayTasks(page, "tomorrow");
    await expect(tasks.getByRole("button", { name: tomorrow })).toBeVisible();
    await expect(tasks.getByRole("button", { name: today })).toBeHidden();
  }
  await saveScreenshot(page, testInfo, "today-tomorrow");

  await page.getByRole("button", { name: "Previous day" }).click();
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(viewTitle(page)).toHaveText("Yesterday");
  if (!onPhone) {
    await expect(todayTasks(page, "yesterday").getByRole("button", { name: today })).toBeHidden();
  }

  await todayButton(page).click();

  await expect(viewTitle(page)).toHaveText("Today");
  await expect(todayButton(page)).toBeHidden();
  await expect(todayTasks(page).getByRole("button", { name: today })).toBeVisible();
  await expect(todayTasks(page).getByRole("button", { name: tomorrow })).toBeHidden();
});

test("lays the day's page beside its tasks on a wide screen, and only the tasks on a phone", async ({
  page,
}, testInfo) => {
  await openSpaceOfItsOwn(page);
  const title = await addTaskForToday(page);
  await openToday(page);
  await expect(todayTasks(page).getByRole("button", { name: title })).toBeVisible();
  const bar = page.getByRole("toolbar", { name: "The day's page" });

  if (testInfo.project.name === "phone") {
    await expect(bar).toBeHidden();
    await expect(dayPage(page, await describeDayInBrowser(page, 0))).toBeHidden();
    return;
  }
  await expect(bar).toBeVisible();
  await expect(dayPage(page, await describeDayInBrowser(page, 0))).toBeVisible();
  await expect(page.getByRole("button", { name: "Capture a task" })).toBeVisible();
  await saveScreenshot(page, testInfo, "today-page");

  await page.getByRole("button", { name: "Next day" }).click();

  await expect(dayPage(page, await describeDayInBrowser(page, 1))).toBeVisible();
});

test("adds a task where the day's page is tapped, opens it from its sticker, and gives the page the whole width", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name === "phone",
    "Only a wide screen lays the day's page beside Today.",
  );
  const space = await openSpaceOfItsOwn(page);
  await openToday(page);
  const day = await describeDayInBrowser(page, 0);
  const nine = await describeTimeInBrowser(page, 9 * 60);
  const title = `Water the plants ${Date.now()}`;
  const sticker = dayPage(page, day).getByRole("button", { name: `Task: ${title}, at ${nine}` });

  await tapOnTimeline(page, day, 9 * 60);
  await expect(page.getByText(`Add to ${day} at ${nine}`)).toBeVisible();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("checkbox", { name: `In ${space}` }).click();
  await page.getByRole("button", { name: "Add task" }).click();

  await expect(sticker).toBeVisible();
  await expect(todayTasks(page).getByRole("button", { name: title })).toBeVisible();
  await saved(page);

  await sticker.click();
  await expect(page.getByLabel("Title")).toHaveValue(title);
  await page.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Give the page the whole width" }).click();
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the day's page" });
  await expect(bringBack).toBeVisible();
  await expect(todayTasks(page)).toBeHidden();
  await expect(sticker).toBeVisible();

  await bringBack.click();
  await expect(todayTasks(page).getByRole("button", { name: title })).toBeVisible();
  await expect(bringBack).toBeHidden();
});

test("keeps a task ticked on Today crossed out until Today is left, ticked here or on another device", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  const here = await addTaskForToday(page);
  const there = await addTaskForToday(page);
  const other = await sameMemberOnAnotherDevice(page, space);
  await openToday(page);
  const tasks = todayTasks(page);

  await tickBox(page, "Tasks for today", here).click();

  await expect(tickBox(page, "Tasks for today", here)).toBeChecked();
  await expect(tasks.getByRole("button", { name: here })).toBeVisible();
  await saved(page);
  await saveScreenshot(page, testInfo, "today-ticked");

  await tickBox(page, "Tasks for today", here).click();
  await expect(tickBox(page, "Tasks for today", here)).not.toBeChecked();
  await tickBox(page, "Tasks for today", here).click();
  await expect(tickBox(page, "Tasks for today", here)).toBeChecked();

  await expectOnAnotherDevice(tickBox(other, space, there)).toBeVisible();
  await tickBox(other, space, there).click();
  await expectOnAnotherDevice(tickBox(page, "Tasks for today", there)).toBeChecked();
  await expect(tasks.getByRole("button", { name: there })).toBeVisible();
  await saved(page);

  await openCard(page, space);
  await openToday(page);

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
  await openToday(page);

  await tickBox(page, "Tasks for today", title).click();
  await expect(tickBox(page, "Tasks for today", title)).toBeChecked();
  await saved(page);
  await tickBox(page, "Tasks for today", title).click();

  await expect(tickBox(page, "Tasks for today", title)).not.toBeChecked();
  await saved(page);
  await openCard(page, space);
  await openToday(page);
  await expect(tickBox(page, "Tasks for today", title)).not.toBeChecked();
});

test("says when today has nothing to do, and shows today's event, the one on now first on a phone and on the day's page on a wide screen", async ({
  page,
}, testInfo) => {
  await signIn(page, memberOfItsOwn(todayMembers, testInfo));
  await upToDate(page);
  await expect(page.getByText("Nothing to do today", { exact: true })).toBeVisible();
  await connectAtFakeGoogle(page, /^Continue as /);
  const title = `Dentist ${Date.now()}`;
  const today = await todayInBrowser(page);
  await showUpcomingEvents(page);
  await page.getByRole("button", { name: "New event" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("checkbox", { name: "All day" }).click();
  await page.getByLabel("First day").fill(today);
  await page.getByLabel("Last day").fill(today);
  await page.getByRole("checkbox", { name: "In Personal" }).click();
  await page.getByRole("button", { name: "Add event" }).click();
  await saved(page);

  await openToday(page);

  const event = page.getByRole("button", { name: `Event: ${title}, Personal, All day` });
  if (testInfo.project.name !== "phone") {
    const onPage = dayPage(page, await describeDayInBrowser(page, 0));
    await expect(
      onPage.getByRole("button", { name: `Event: ${title}`, exact: true }),
    ).toBeVisible();
    await expect(event).toBeHidden();
    return;
  }
  await expect(event).toBeVisible();
  await saveScreenshot(page, testInfo, "today-event");
  await event.click();
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(title);
  await page.getByRole("button", { name: "Close" }).click();

  const onNow = `Piano ${Date.now()}`;
  await addEventOnNow(page, onNow);
  await openToday(page);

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
  await showUpcomingEvents(page);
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
