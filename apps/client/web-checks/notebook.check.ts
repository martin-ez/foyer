import { expect, type Locator, type Page, type TestInfo, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { memberOfItsOwn } from "./google-calendar";
import { saveScreenshot } from "./screenshot";
import { notebookMembers, signIn } from "./sign-in";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  createSpaceOfItsOwn,
  openSpace,
  pageTitle,
  stickerOf,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

async function upToDate(page: Page) {
  await expect(page.getByText("Up to date")).toBeVisible({ timeout: bundleBuildTimeout });
}

/** Signs in as the Notebook checks' member for this viewport, creates a space of the check's own
 *  and opens its page in the Tasks, and returns its name. */
async function openSpaceOfItsOwn(page: Page, testInfo: TestInfo): Promise<string> {
  await signIn(page, memberOfItsOwn(notebookMembers, testInfo));
  await upToDate(page);
  const space = await createSpaceOfItsOwn(page);
  await openSpace(page, space);
  return space;
}

async function openNotebookOf(page: Page, space: string) {
  await page.getByRole("tab", { name: "Notebook" }).click();
  await page.getByRole("button", { name: "Notebooks" }).click();
  await page.getByRole("checkbox", { name: `${space} notebook` }).click();
  await expect(pageTitle(page)).toHaveText(`${space} notebook`);
}

function notePage(page: Page, title: string, number: number): Locator {
  return page.getByLabel(`${title}, page ${number}`, { exact: true }).last();
}

async function saved(page: Page) {
  await expect(page.getByText(/not saved yet|Couldn't save/)).toBeHidden();
}

async function newNote(page: Page, title: string) {
  await page.getByRole("button", { name: "New note" }).click();
  await expect(page.getByLabel("Note title")).toHaveValue(/^Note, /);
  await page.getByLabel("Note title").fill(title);
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await saved(page);
}

async function typeOn(page: Page, sheet: Locator, text: string) {
  await page.getByRole("button", { name: "Add text" }).click();
  await expect(page.getByText("Tap the page where the text goes.")).toBeVisible();
  const box = await boxOf(sheet);
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.3);
  await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
  await page.keyboard.type(text);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: text, exact: true })).toBeVisible();
  await saved(page);
}

test("makes a note in a space's notebook, writes on it, adds and deletes pages, and another device sees it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page, testInfo);
  await openNotebookOf(page, space);
  await expect(page.getByText(`No notes in ${space} yet.`)).toBeVisible();

  const title = `Gift ideas ${Date.now()}`;
  await newNote(page, title);
  await typeOn(page, notePage(page, title, 1), "Scarf for Sam");

  await page.getByRole("button", { name: "Add page" }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await typeOn(page, notePage(page, title, 2), "Book for Alex");
  await saveScreenshot(page, testInfo, "notebook-note-page");

  await page.getByRole("button", { name: "Delete page" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(page.getByRole("button", { name: "Next page" })).toBeDisabled();
  await page.getByRole("button", { name: "Add page" }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await saved(page);

  const other = await page.context().newPage();
  await other.goto("/");
  await upToDate(other);
  await openNotebookOf(other, space);
  await expectOnAnotherDevice(notePage(other, title, 1)).toBeVisible();
  await expect(other.getByRole("button", { name: "Scarf for Sam", exact: true })).toBeVisible();
  await other.getByRole("button", { name: "Next page" }).click();
  await expect(notePage(other, title, 2)).toBeVisible();
  await expect(other.getByRole("button", { name: "Book for Alex", exact: true })).toBeHidden();
  await saveScreenshot(other, testInfo, "notebook-on-another-device");
});

test("makes a note from the whole Notebook in the space last picked there, and puts it under a task", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page, testInfo);
  const task = await addTask(page, `Party ${Date.now()}`);

  await page.getByRole("tab", { name: "Notebook" }).click();
  await expect(pageTitle(page)).toHaveText("Notebook");
  await page.getByRole("checkbox", { name: `New notes in ${space}` }).click();
  await page.reload();
  await upToDate(page);
  await expect(page.getByRole("checkbox", { name: `New notes in ${space}` })).toBeChecked();
  const title = `Ideas ${Date.now()}`;
  await newNote(page, title);
  await page.getByRole("button", { name: "About this note" }).click();
  await expect(page.getByText(`In ${space}`, { exact: true })).toBeVisible();
  await page.getByLabel("Put it under a task or note").fill(task);
  await page.getByRole("button", { name: `Put under “${task}”` }).click();
  await expect(page.getByText(`Under “${task}”`)).toBeVisible();
  await saved(page);
  await saveScreenshot(page, testInfo, "notebook-note-under-task");

  await openSpace(page, space);
  await stickerOf(page, task).click();
  const onBody = page.getByRole("button", { name: `Note: ${title}` });
  await expect(onBody).toBeVisible();
  await saveScreenshot(page, testInfo, "notebook-note-on-task-page");
  await onBody.click();
  await expect(pageTitle(page)).toHaveText("Notebook");
  await expect(notePage(page, title, 1)).toBeVisible();
});

test("opens the task under a note from the note's first page", async ({ page }, testInfo) => {
  const space = await openSpaceOfItsOwn(page, testInfo);
  const task = await addTask(page, `Wrap presents ${Date.now()}`);
  await openNotebookOf(page, space);
  const title = `Birthday ${Date.now()}`;
  await newNote(page, title);

  await openSpace(page, space);
  await stickerOf(page, task).click();
  await page.getByLabel("Put it under another task").fill(title);
  await page.getByRole("button", { name: `Put under “${title}”` }).click();
  await expect(page.getByText(`Under “${title}”`)).toBeVisible();
  await saved(page);
  await page.getByRole("button", { name: `Open “${title}”` }).click();

  await expect(pageTitle(page)).toHaveText(`${space} notebook`);
  await expect(notePage(page, title, 1)).toBeVisible();
  await stickerOf(page, task).click();
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(task);
  await saveScreenshot(page, testInfo, "notebook-task-under-note");
});

test("deletes an empty page without asking, takes a note out, moves it, opens it from the Overview and deletes it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page, testInfo);
  const task = await addTask(page, `Garden ${Date.now()}`);
  const elsewhere = await createSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const title = `Seeds ${Date.now()}`;
  await newNote(page, title);

  await page.getByRole("button", { name: "Add page" }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await page.getByRole("button", { name: "Delete page" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete it" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Delete page" })).toBeHidden();

  await page.getByRole("button", { name: "About this note" }).click();
  await page.getByLabel("Put it under a task or note").fill(task);
  await page.getByRole("button", { name: `Put under “${task}”` }).click();
  await page.getByRole("button", { name: `Take it out of “${task}”` }).click();
  await expect(page.getByText(`Under “${task}”`)).toBeHidden();
  await page.getByRole("button", { name: `Move to ${elsewhere}` }).click();
  await expect(page.getByText(`No notes in ${space} yet.`)).toBeVisible();
  await saved(page);

  await page.goto("/overview");
  await upToDate(page);
  const notes = page.getByRole("list", { name: "Recent notes" });
  await notes.getByRole("button", { name: `Open “${title}”` }).click();
  await expect(pageTitle(page)).toHaveText("Notebook");
  await expect(notePage(page, title, 1)).toBeVisible();

  await page.getByRole("button", { name: "About this note" }).click();
  await expect(page.getByText(`In ${elsewhere}`, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Delete note" }).click();
  await expect(page.getByText("Delete this note and its pages?")).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(notePage(page, title, 1)).toBeHidden();
  await openNotebookOf(page, elsewhere);
  await expect(page.getByText(`No notes in ${elsewhere} yet.`)).toBeVisible();
  await saved(page);
});
