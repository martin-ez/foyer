import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { doubleTapOnTimeline, openToday } from "./calendar-pages";
import {
  blankSticker,
  chooseFromNoteMenu,
  newNote,
  notebookLayer,
  notePage,
  openNotebookOf,
} from "./notes";
import { describeDayInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import {
  addDatedTask,
  addTask,
  bundleBuildTimeout,
  closeDetails,
  createSpaceOfItsOwn,
  dayInBrowser,
  detailsOf,
  itemLayer,
  openSpace,
  openSpaceOfItsOwn,
  pickTaskWhen,
  todayInBrowser,
} from "./tasks";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 90_000);
  space = await openSpaceOfItsOwn(page);
});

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

  const list = page.getByRole("list", { name: space });
  await list.getByRole("checkbox", { name: `Done: ${ticked}` }).click();

  await expect(rowOf(page, space, overdue)).toContainText(`since ${yesterday.said}`);
  await expect(rowOf(page, space, dated)).toContainText(later.said);
  await expect(list.getByRole("checkbox", { name: `Done: ${ticked}` })).toBeChecked();
  await saved(page);
  await saveScreenshot(page, testInfo, "list-rows");

  await openToday(page);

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
  await chooseFromNoteMenu(page, "Put under another item");
  await page.getByLabel("Put it under another item").fill(party);
  await page.getByRole("button", { name: `Put under “${party}”` }).click();
  await saved(page);

  await openSpace(page, space);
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

  await expect(notebookLayer(page, space)).toBeVisible();
  await expect(notePage(page, ideas, 1)).toBeVisible();
});

test("changes a task's date from its row's second line, and its space from its row in Today", async ({
  page,
}, testInfo) => {
  const later = await dayInBrowser(page, 3);
  const after = await dayInBrowser(page, 5);
  const dated = await addDatedTask(page, later.date);

  await rowOf(page, space, dated).getByRole("button", { name: later.said }).click();
  const details = detailsOf(page, dated);
  await expect(details).toBeVisible();
  await expect(itemLayer(page, dated)).toHaveCount(0);
  await saveScreenshot(page, testInfo, "list-row-details");
  await pickTaskWhen(page, after.date);
  await details.getByRole("button", { name: "Save" }).click();
  await closeDetails(page, dated);
  await expect(rowOf(page, space, dated)).toContainText(after.said);
  await saved(page);

  const today = await addDatedTask(page, await todayInBrowser(page));
  const other = await createSpaceOfItsOwn(page);
  await openToday(page);
  await rowOf(page, "Tasks", today)
    .getByRole("button", { name: `In ${space}` })
    .click();
  const move = page.getByRole("dialog", { name: `Move “${today}”` });
  await expect(move).toBeVisible();
  await expect(itemLayer(page, today)).toHaveCount(0);
  await saveScreenshot(page, testInfo, "list-row-move");
  await move.getByRole("button", { name: `Move to ${other}`, exact: true }).click();

  await expect(move).toBeHidden();
  await expect(rowOf(page, "Tasks", today)).toContainText(other);
  await saved(page);
});

test("leaves Escape to a sticker being stuck on the page beside a row's sheet, then closes the sheet with the next, on an iPad", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "ipad", "Only a wide screen leaves the page beside a sheet.");
  const today = await addDatedTask(page, await todayInBrowser(page));
  await openToday(page);
  await rowOf(page, "Tasks", today)
    .getByRole("button", { name: `In ${space}` })
    .click();
  const move = page.getByRole("dialog", { name: `Move “${today}”` });
  await expect(move).toBeVisible();

  await doubleTapOnTimeline(page, await describeDayInBrowser(page, 0), 9 * 60);
  await page.keyboard.type("Seed");
  await page.keyboard.press("Escape");
  await expect(blankSticker(page)).toHaveCount(0);
  await expect(move).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(move).toBeHidden();
});

test("closes the details a row opened once its task is deleted from them", {
  tag: oneViewport,
}, async ({ page }) => {
  const later = await dayInBrowser(page, 3);
  const dated = await addDatedTask(page, later.date);

  await rowOf(page, space, dated).getByRole("button", { name: later.said }).click();
  const details = detailsOf(page, dated);
  await details.getByRole("button", { name: "Delete task" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();

  await expect(details).toBeHidden();
  await expect(rowOf(page, space, dated)).toHaveCount(0);
  await expect(itemLayer(page, dated)).toHaveCount(0);
});
