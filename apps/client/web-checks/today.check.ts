import { expect, type Page, test } from "@playwright/test";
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
  pageTitle,
  stickerOf,
  todayInBrowser,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

async function addTaskForToday(page: Page): Promise<string> {
  const title = await addTask(page);
  await stickerOf(page, title).click();
  await page.getByLabel("Date").fill(await todayInBrowser(page));
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await saved(page);
  return title;
}

test("lists today's tasks, to open and to tick", async ({ page }, testInfo) => {
  await openSpaceOfItsOwn(page);
  const title = await addTaskForToday(page);

  await openCard(page, "Today");

  await expect(pageTitle(page)).toHaveText("Today");
  await expect(page.getByText(await describeDayInBrowser(page, 0), { exact: true })).toBeVisible();
  const tasks = page.getByRole("list", { name: "Tasks" });
  await expect(tasks.getByRole("button", { name: title })).toBeVisible();
  await saveScreenshot(page, testInfo, "today");

  await tasks.getByRole("button", { name: title }).click();
  await expect(page.getByLabel("Title")).toHaveValue(title);
  await expect(page.getByRole("button", { name: "Show on its page" })).toBeHidden();
  await page.getByRole("button", { name: "Close" }).click();
  await tasks.getByRole("checkbox", { name: `Done: ${title}` }).click();
  await expect(tasks.getByRole("button", { name: title })).toBeHidden();
});

test("says when today has nothing, then lists today's events, and opens one", async ({
  page,
}, testInfo) => {
  await signIn(page, memberOfItsOwn(todayMembers, testInfo));
  await upToDate(page);
  await expect(page.getByText("No events today", { exact: true })).toBeVisible();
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

  const events = page.getByRole("list", { name: "Events" });
  await expect(events.getByRole("button", { name: `Event: ${title}` })).toBeVisible();
  await expect(events.getByText("No events today")).toBeHidden();
  await expect(events.getByText("Personal", { exact: true })).toBeVisible();
  await events.getByRole("button", { name: `Event: ${title}` }).click();
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(title);
});
