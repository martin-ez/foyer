import { expect, type Page, test } from "@playwright/test";
import { openCard } from "./moving";
import { newNote, notePage, openNotebookOf } from "./notes";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import { addTask, bundleBuildTimeout, openSpace, openSpaceOfItsOwn, stickerOf } from "./tasks";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 90_000);
  space = await openSpaceOfItsOwn(page);
});

function dayInBrowser(page: Page, days: number): Promise<{ date: string; said: string }> {
  return page.evaluate((offset) => {
    const now = new Date();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const two = (value: number) => String(value).padStart(2, "0");
    const format = { weekday: "short", day: "numeric", month: "short" } as const;
    return {
      date: `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`,
      said: new Intl.DateTimeFormat(undefined, format).format(day),
    };
  }, days);
}

async function addDatedTask(page: Page, date: string, time = ""): Promise<string> {
  const title = await addTask(page, `Renew the car tax ${Date.now()}`);
  await stickerOf(page, title).click();
  await page.getByLabel("Date").fill(date);
  if (time) await page.getByLabel("Time").fill(time);
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await saved(page);
  return title;
}

function rowOf(page: Page, list: string, title: string) {
  return page.getByRole("list", { name: list }).getByRole("listitem").filter({ hasText: title });
}

test("says each task's date, or since when it's overdue, under its title", async ({
  page,
}, testInfo) => {
  const yesterday = await dayInBrowser(page, -1);
  const later = await dayInBrowser(page, 3);
  const overdue = await addDatedTask(page, yesterday.date);
  const dated = await addDatedTask(page, later.date);
  const ticked = await addTask(page, `Call the plumber ${Date.now()}`);

  await page.getByRole("button", { name: "List", exact: true }).click();
  const list = page.getByRole("list", { name: space });
  await list.getByRole("checkbox", { name: `Done: ${ticked}` }).click();
  await page.getByRole("checkbox", { name: "Show done" }).click();

  await expect(rowOf(page, space, overdue)).toContainText(`since ${yesterday.said}`);
  await expect(rowOf(page, space, dated)).toContainText(later.said);
  await expect(list.getByRole("checkbox", { name: `Done: ${ticked}` })).toBeChecked();
  await saved(page);
  await saveScreenshot(page, testInfo, "list-rows");

  await openCard(page, "Today");

  const inToday = rowOf(page, "Tasks", overdue);
  await expect(inToday).toContainText(space);
  await expect(inToday).toContainText(`since ${yesterday.said}`);
  await expect(page.getByRole("list", { name: "Tasks" }).getByText(dated)).toBeHidden();
});

test("lists a note under its task, and opens it", async ({ page }, testInfo) => {
  const party = await addTask(page, `Party ${Date.now()}`);
  await openNotebookOf(page, space);
  const ideas = `Guest ideas ${Date.now()}`;
  await newNote(page, ideas);
  await page.getByRole("button", { name: "About this note" }).click();
  await page.getByLabel("Put it under a task or note").fill(party);
  await page.getByRole("button", { name: `Put under “${party}”` }).click();
  await saved(page);

  await openSpace(page, space);
  await page.getByRole("button", { name: "List", exact: true }).click();
  const names = await page
    .getByRole("list", { name: space })
    .getByRole("listitem")
    .allTextContents();
  expect(names.findIndex((name) => name.startsWith(ideas))).toBe(
    names.findIndex((name) => name.startsWith(party)) + 1,
  );
  await saveScreenshot(page, testInfo, "list-note-under-task");

  await page
    .getByRole("list", { name: space })
    .getByRole("button", { name: `Note: ${ideas}` })
    .click();

  await expect(notePage(page, ideas, 1)).toBeVisible();
});
