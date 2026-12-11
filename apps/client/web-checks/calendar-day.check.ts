import { expect, type Page, test } from "@playwright/test";
import {
  dayPage,
  describeHourInBrowser,
  layPaper,
  putPaperBack,
  restingBoxOf,
} from "./calendar-pages";
import { openCard } from "./moving";
import { dayTitleInBrowser, describeDayInBrowser, openFoyerAgain } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  bundleBuildTimeout,
  closeItem,
  itemLayer,
  openSpaceOfItsOwn,
  openTaskDetails,
  todayInBrowser,
  viewTitle,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

async function addTaskOnDay(page: Page, days: number, time = ""): Promise<string> {
  const title = await addTask(page);
  await openTaskDetails(page, title);
  const [year = 0, month = 1, day = 1] = (await todayInBrowser(page)).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
  await page.getByLabel("Date", { exact: true }).fill(date);
  if (time) await page.getByLabel("Time", { exact: true }).fill(time);
  await page.getByRole("button", { name: "Save" }).click();
  await closeItem(page, title);
  await saved(page);
  return title;
}

function dayTasks(page: Page, day: string) {
  return page.getByRole("list", { name: `Tasks for ${day}` });
}

test("lists the day's tasks beside its page on a wide screen, a day at a time, and ticks them there", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "Only a wide screen lists a day's tasks.");
  await openSpaceOfItsOwn(page);
  const today = await addTaskOnDay(page, 0);
  const tomorrow = await addTaskOnDay(page, 1, "10:00");
  await openCard(page, "Calendar");

  await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 0));
  await expect(dayTasks(page, "today").getByRole("button", { name: today })).toBeVisible();
  await expect(dayTasks(page, "today").getByRole("button", { name: tomorrow })).toBeHidden();
  await expect(dayPage(page, await describeDayInBrowser(page, 0))).toBeVisible();
  await expect(page.getByRole("button", { name: "Capture", exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "calendar-day");

  await page.getByRole("button", { name: "Next day" }).click();

  await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 1));
  const tasks = dayTasks(page, "tomorrow");
  await expect(tasks.getByRole("button", { name: tomorrow })).toBeVisible();
  await expect(tasks.getByRole("button", { name: today })).toBeHidden();
  await expect(dayPage(page, await describeDayInBrowser(page, 1))).toBeVisible();
  const tick = tasks.getByRole("checkbox", { name: `Done: ${tomorrow}` });
  await tick.click();
  await expect(tick).toBeChecked();
  await expect(tasks.getByRole("button", { name: tomorrow })).toBeVisible();
  await saved(page);

  await tasks.getByRole("button", { name: tomorrow }).click();
  await expect(itemLayer(page, tomorrow)).toBeVisible();
  await closeItem(page, tomorrow);

  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 0));
  await expect(dayTasks(page, "today").getByRole("button", { name: today })).toBeVisible();
});

test("lists every day on a phone, and lays the day's page over the list, as tall as the room, with its hours beside it", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "phone",
    "A wide screen lays the day's tasks beside its page.",
  );
  await openSpaceOfItsOwn(page);
  const title = await addTaskOnDay(page, 1, "09:00");
  await openCard(page, "Calendar");
  await expect(dayTasks(page, "today")).toBeVisible();
  await expect(dayPage(page, await describeDayInBrowser(page, 0))).toHaveCount(0);

  await page.getByRole("button", { name: "Next day" }).click();
  await expect(dayTasks(page, "tomorrow").getByRole("button", { name: title })).toBeVisible();
  await expect(dayPage(page, await describeDayInBrowser(page, 1))).toHaveCount(0);

  await layPaper(page, "Day page");
  const day = dayPage(page, await describeDayInBrowser(page, 1));
  await expect(day).toBeVisible();
  await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 1));
  await expect(page.getByRole("toolbar", { name: "The day's page" })).toHaveCount(0);
  const seven = day.getByText(await describeHourInBrowser(page, 7 * 60), { exact: true });
  await expect(seven).toBeInViewport();
  const sticker = day.getByRole("button", { name: new RegExp(`^Task: ${title}`) });
  await expect(sticker).toBeVisible();
  await saveScreenshot(page, testInfo, "calendar-day");

  await sticker.click();
  await expect(itemLayer(page, title)).toBeVisible();
  await closeItem(page, title);

  await page.getByRole("button", { name: "Next day" }).click();
  await expect(dayPage(page, await describeDayInBrowser(page, 2))).toBeVisible();
  await restingBoxOf(page, dayPage(page, await describeDayInBrowser(page, 2)));

  await putPaperBack(page);
  await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 2));
  await expect(page.getByText(/^No tasks on /)).toBeVisible();
});

test("stays on the day it shows past midnight, and moves on to the new day once Foyer is opened again, whether it shows today or another day", async ({
  page,
}, testInfo) => {
  const real = new Date();
  const lateOn = (days: number) =>
    new Date(real.getFullYear(), real.getMonth(), real.getDate() + days, 23, 58);
  await page.clock.install({ time: lateOn(0) });
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
  await expect(viewTitle(page)).toHaveText("Today");
  const todayButton = page.getByRole("button", { name: "Today", exact: true });

  await page.getByRole("button", { name: "Next day" }).click();
  await expect(viewTitle(page)).toHaveText("Tomorrow");
  await expect(todayButton).toBeVisible();
  await page.clock.fastForward("03:00");
  await page.clock.runFor(2000);
  await expect(viewTitle(page)).toHaveText("Tomorrow");
  await openFoyerAgain(page);
  await expect(viewTitle(page)).toHaveText("Today");
  await expect(todayButton).toBeHidden();
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(viewTitle(page)).toHaveText("Yesterday");

  await todayButton.click();
  await page.clock.setSystemTime(lateOn(1));
  await page.clock.fastForward("03:00");
  await page.clock.runFor(2000);
  const onWide = testInfo.project.name !== "phone";
  if (onWide) await expect(dayPage(page, await describeDayInBrowser(page, -1))).toBeVisible();
  await openFoyerAgain(page);
  await expect(viewTitle(page)).toHaveText("Today");
  await expect(dayTasks(page, "today")).toBeVisible();
  if (onWide) await expect(dayPage(page, await describeDayInBrowser(page, 0))).toBeVisible();
});
