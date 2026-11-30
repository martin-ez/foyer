import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { saveScreenshot } from "./screenshot";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  openSpace,
  openSpaceOfItsOwn,
  pageTitle,
  sameMemberOnAnotherDevice,
  stickerOf,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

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

async function renameNote(page: Page, title: string) {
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
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await expect(page.getByText(`No notes in ${space} yet.`)).toBeVisible();

  await page.getByRole("button", { name: "New note" }).click();
  await expect(page.getByLabel("Note title")).toHaveValue(/^Note, /);
  const title = `Gift ideas ${Date.now()}`;
  await renameNote(page, title);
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

  const other = await sameMemberOnAnotherDevice(page, space);
  await openNotebookOf(other, space);
  await expectOnAnotherDevice(notePage(other, title, 1)).toBeVisible();
  await expect(other.getByRole("button", { name: "Scarf for Sam", exact: true })).toBeVisible();
  await other.getByRole("button", { name: "Next page" }).click();
  await expect(notePage(other, title, 2)).toBeVisible();
  await expect(other.getByRole("button", { name: "Book for Alex", exact: true })).toBeHidden();
  await saveScreenshot(other, testInfo, "notebook-on-another-device");
});

test("finds a note in the whole Notebook, puts it under a task, and opens it from the task's page", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  const task = await addTask(page, `Party ${Date.now()}`);

  await page.getByRole("tab", { name: "Notebook" }).click();
  await expect(pageTitle(page)).toHaveText("Notebook");
  await page.getByRole("checkbox", { name: `New notes in ${space}` }).click();
  await page.getByRole("button", { name: "New note" }).click();
  const title = `Ideas ${Date.now()}`;
  await renameNote(page, title);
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
