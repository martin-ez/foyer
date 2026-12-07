import { expect, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import {
  aboutFreshPage,
  expectNotebookOpened,
  freshPage,
  newNote,
  notePage,
  openNotebookOf,
  openSpaceOfItsOwnAsNotebookMember,
  putNotebookBack,
  typeOn,
} from "./notes";
import { saveScreenshot } from "./screenshot";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  bundleBuildTimeout,
  createSpaceOfItsOwn,
  openSpace,
  stickerOf,
  taskRow,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

test("makes a note in a space's notebook, writes on it, adds and deletes pages, and another device sees it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
  await openNotebookOf(page, space);

  const title = `Gift ideas ${Date.now()}`;
  await newNote(page, space, title, "Scarf for Sam");

  await page.getByRole("button", { name: "Add a page" }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await typeOn(page, notePage(page, title, 2), "Book for Alex");
  await saveScreenshot(page, testInfo, "notebook-note-page");

  await page.getByRole("button", { name: "Delete page" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(page.getByRole("button", { name: "Next page", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Add a page" }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await saved(page);

  const other = await page.context().newPage();
  await other.goto("/");
  await upToDate(other);
  await openNotebookOf(other, space);
  await expectOnAnotherDevice(notePage(other, title, 1)).toBeVisible();
  await expect(other.getByRole("button", { name: "Scarf for Sam", exact: true })).toBeVisible();
  await other.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(notePage(other, title, 2)).toBeVisible();
  await expect(other.getByRole("button", { name: "Book for Alex", exact: true })).toBeHidden();
  await saveScreenshot(other, testInfo, "notebook-on-another-device");
});

test(
  "puts a note under a task, and opens it from its sticker on the task's page",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
    const task = await addTask(page, `Party ${Date.now()}`);

    await openNotebookOf(page, space);
    const title = `Ideas ${Date.now()}`;
    await newNote(page, space, title);
    await page.getByRole("button", { name: "About this note" }).click();
    await expect(page.getByText(`In ${space}`, { exact: true })).toBeVisible();
    await page.getByLabel("Put it under a task or note").fill(task);
    await page.getByRole("button", { name: `Put under “${task}”` }).click();
    await expect(page.getByText(`Under “${task}”`)).toBeVisible();
    await saved(page);
    await saveScreenshot(page, testInfo, "notebook-note-under-task");

    await openSpace(page, space);
    await taskRow(page, task).click();
    const onBody = page.getByRole("button", { name: `Note: ${title}` });
    await expect(onBody).toBeVisible();
    await saveScreenshot(page, testInfo, "notebook-note-on-task-page");
    await onBody.click();
    await expectNotebookOpened(page, testInfo, space);
    await expect(notePage(page, title, 1)).toBeVisible();
  },
);

test(
  "opens a note stuck on a page in another space's notebook in its own space's notebook",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
    await openNotebookOf(page, space);
    const recipes = `Recipes ${Date.now()}`;
    await newNote(page, space, recipes);
    const elsewhere = await createSpaceOfItsOwn(page);
    await openNotebookOf(page, elsewhere);
    const menu = `Menu ${Date.now()}`;
    await newNote(page, elsewhere, menu);

    await page.getByRole("button", { name: "Stick something here" }).click();
    await page.getByLabel("Find something to stick here").fill(recipes);
    await page.getByRole("button", { name: `Stick note “${recipes}” in ${space}` }).click();
    await page
      .getByRole("dialog", { name: "Stick on this page" })
      .getByRole("button", { name: "Close" })
      .click();
    await page.getByRole("button", { name: `Note: ${recipes}` }).click();

    await expectNotebookOpened(page, testInfo, space);
    await expect(notePage(page, recipes, 1)).toBeVisible();
  },
);

test(
  "opens the task under a note from the note's first page",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
    const task = await addTask(page, `Wrap presents ${Date.now()}`);
    await openNotebookOf(page, space);
    const title = `Birthday ${Date.now()}`;
    await newNote(page, space, title);

    await openSpace(page, space);
    await taskRow(page, task).click();
    await page.getByLabel("Put it under another task").fill(title);
    await page.getByRole("button", { name: `Put under “${title}”` }).click();
    await expect(page.getByText(`Under “${title}”`)).toBeVisible();
    await saved(page);
    await page.getByRole("button", { name: `Open “${title}”` }).click();

    await expectNotebookOpened(page, testInfo, space);
    await expect(notePage(page, title, 1)).toBeVisible();
    await stickerOf(page, task).click();
    await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(task);
    await saveScreenshot(page, testInfo, "notebook-task-under-note");
  },
);

test(
  "deletes an empty page without asking, takes a note out, moves it, opens it in its new space and deletes it",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
    const task = await addTask(page, `Garden ${Date.now()}`);
    const elsewhere = await createSpaceOfItsOwn(page);
    await openNotebookOf(page, space);
    const title = `Seeds ${Date.now()}`;
    await newNote(page, space, title);

    await page.getByRole("button", { name: "Add a page" }).click();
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
    await expect(notePage(page, title, 1)).toBeHidden();
    await saved(page);

    await openNotebookOf(page, elsewhere);
    await expect(notePage(page, title, 1)).toBeVisible();

    await page.getByRole("button", { name: "About this note" }).click();
    await expect(page.getByText(`In ${elsewhere}`, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Delete note" }).click();
    const question = page.getByRole("dialog", { name: `Delete “${title}”?` });
    await expect(question).toContainText("Its pages go with it.");
    await question.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(notePage(page, title, 1)).toBeHidden();
    await expect(aboutFreshPage(page, elsewhere)).toBeVisible();
    await saved(page);
  },
);

test("opens a space's notebook on a fresh page, which makes nothing until something is put on it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
  await openNotebookOf(page, space);
  await expect(aboutFreshPage(page, space)).toBeVisible();
  await expect(freshPage(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "New note" })).toBeDisabled();
  await saveScreenshot(page, testInfo, "notebook-fresh-page");

  await page.reload();
  await upToDate(page);
  await openNotebookOf(page, space);
  await expect(aboutFreshPage(page, space)).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous page" }).first()).toBeDisabled();

  await typeOn(page, freshPage(page), "Seed swap on Saturday");
  await expect(aboutFreshPage(page, space)).toBeHidden();
  await expect(page.getByLabel("Note title")).toHaveValue(/^Note, /);
  const title = await page.getByLabel("Note title").inputValue();
  await expect(page.getByRole("button", { name: "New note" })).toBeEnabled();
  await putNotebookBack(page);
  await openNotebookOf(page, space);
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(page.getByRole("button", { name: "Next page", exact: true }).first()).toBeDisabled();

  const other = await page.context().newPage();
  await other.goto("/");
  await upToDate(other);
  await openNotebookOf(other, space);
  await expectOnAnotherDevice(notePage(other, title, 1)).toBeVisible();
  await expect(
    other.getByRole("button", { name: "Seed swap on Saturday", exact: true }),
  ).toBeVisible();
});

test("opens a space's notebook on the page changed today, and New note on a fresh page after it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
  await openNotebookOf(page, space);
  const title = `Garden plans ${Date.now()}`;
  await newNote(page, space, title, "East bed: tomatoes");
  await putNotebookBack(page);

  await openNotebookOf(page, space);
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(aboutFreshPage(page, space)).toBeHidden();
  await saveScreenshot(page, testInfo, "notebook-changed-today");

  await page.getByRole("button", { name: "New note" }).click();
  await expect(aboutFreshPage(page, space)).toBeVisible();
  await page.getByRole("button", { name: "Previous page" }).first().click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await page.getByRole("button", { name: "Next page", exact: true }).first().click();
  await expect(aboutFreshPage(page, space)).toBeVisible();

  const other = await page.context().newPage();
  await other.goto("/");
  await upToDate(other);
  await openNotebookOf(other, space);
  await expectOnAnotherDevice(notePage(other, title, 1)).toBeVisible();
});

test("prints a note's head on its first page and a fresh page's, and with the whole width, the next page's edge, or the back cover after the last page", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
  await openNotebookOf(page, space);
  const headLine = page.getByText(new RegExp(`^${space} · `));
  await expect(aboutFreshPage(page, space)).toBeVisible();
  await expect(headLine).toBeVisible();
  await saveScreenshot(page, testInfo, "notebook-head-fresh-page");

  const first = `Garden plans ${Date.now()}`;
  await newNote(page, space, first, "East bed");
  await expect(page.getByText(first, { exact: true })).toBeVisible();
  await expect(headLine).toBeVisible();
  await page
    .getByRole("radiogroup", { name: "Guides" })
    .getByRole("radio", { name: "Dotted", exact: true })
    .click();
  await page.getByRole("button", { name: "Add a page" }).click();
  await expect(notePage(page, first, 2)).toBeVisible();
  await expect(headLine).toBeHidden();
  const second = `Seed swap ${Date.now()}`;
  await newNote(page, space, second, "Saturday");
  await expect(page.getByText(second, { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "notebook-head");

  if (testInfo.project.name === "phone") return;
  await putNotebookBack(page);
  const previous = page.getByRole("toolbar", { name: "The notebook" }).getByRole("button", {
    name: "Previous page",
  });
  await previous.click();
  await expect(notePage(page, first, 2)).toBeVisible();
  await page.getByRole("button", { name: "Give the notebook the whole width" }).click();
  const turn = page.getByRole("button", { name: "Turn to the next page" });
  await expect(turn).toBeVisible();
  await expect(page.getByText(second, { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "notebook-next-page-edge");

  await turn.click();
  await expect(notePage(page, second, 1)).toBeVisible();
  await expect(turn).toHaveCount(0);
  await saveScreenshot(page, testInfo, "notebook-back-cover");
});
