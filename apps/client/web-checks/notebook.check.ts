import { Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { expect, type Locator, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { framesSentBy, inkDevice, inkPixels, lastInkPulled, line } from "./ink";
import {
  addNotePage,
  chooseFromNoteMenu,
  chooseGuides,
  expectOnFreshPage,
  freshPage,
  newNote,
  notebookLayer,
  noteMenu,
  notePage,
  openNotebookOf,
  putNotebookBack,
  renameNote,
  stickOnNotebookPage,
  typeOn,
} from "./notes";
import { saveScreenshot } from "./screenshot";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  bundleBuildTimeout,
  createSpaceOfItsOwn,
  itemLayer,
  openDetails,
  openFromList,
  openSpace,
  openSpaceOfItsOwn,
  openTaskDetails,
  stickerOf,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

test("makes a note in a space's notebook, writes on it, adds and deletes pages, and another device sees it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);

  const title = `Gift ideas ${Date.now()}`;
  await newNote(page, title, "Scarf for Sam");

  await addNotePage(page);
  await expect(notePage(page, title, 2)).toBeVisible();
  const rename = page.getByRole("menuitem", { name: "Rename" });
  await noteMenu(page).click();
  await expect(rename).toBeVisible();
  await saveScreenshot(page, testInfo, "notebook-note-menu");
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(rename).toBeHidden();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await typeOn(page, notePage(page, title, 2), "Book for Alex");
  await saveScreenshot(page, testInfo, "notebook-note-page");

  await chooseFromNoteMenu(page, "Delete this page");
  const question = page.getByText("Delete this page and what's on it?");
  await expect(question).toBeVisible();
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(question).toBeHidden();
  await expect(notePage(page, title, 2)).toBeVisible();
  await chooseFromNoteMenu(page, "Delete this page");
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(page.getByText(/^Page 1 of 2( · swipe to turn)?$/)).toBeVisible();
  await addNotePage(page);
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
  "puts a note under a task, and opens it from its row in the task's document",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwn(page);
    const task = await addTask(page, `Party ${Date.now()}`);

    await openNotebookOf(page, space);
    const title = `Ideas ${Date.now()}`;
    await newNote(page, title);
    await chooseFromNoteMenu(page, "Put under another item");
    await page.getByLabel("Put it under a task or note").fill(task);
    await page.getByRole("button", { name: `Put under “${task}”` }).click();
    await expect(page.getByText(`Under “${task}”`)).toBeVisible();
    await saved(page);
    await saveScreenshot(page, testInfo, "notebook-note-under-task");

    await openSpace(page, space);
    await openFromList(page, task);
    const row = itemLayer(page, task).getByRole("button", { name: `Note: ${title}` });
    await expect(row).toBeVisible();
    await saveScreenshot(page, testInfo, "notebook-note-in-task-document");
    await row.click();
    await expect(notebookLayer(page, space)).toBeVisible();
    await expect(notePage(page, title, 1)).toBeVisible();
  },
);

test("shows on a note's sticker the ink another device wrote on the note's first page", async ({
  page,
}, testInfo) => {
  const sent = framesSentBy(page);
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const title = `Basket ${Date.now()}`;
  await newNote(page, title);
  const firstPage = await lastInkPulled(sent);
  expect(firstPage).toMatch(/^item:/);
  const picnic = `Picnic ${Date.now()}`;
  await newNote(page, picnic, () => stickOnNotebookPage(page, freshPage(page), title));
  await saved(page);

  const iPad = await inkDevice(page);
  await iPad.addStrokes(
    firstPage,
    [120, 180, 240, 300].map((y) => ({
      samples: line({ x: 60, y }, { x: 520, y }),
      tool: Tool.MONOLINE,
      size: 16,
    })),
  );
  await page.reload();
  await upToDate(page);
  await openNotebookOf(page, space);
  if (await notePage(page, title, 1).isVisible()) {
    await page.getByRole("button", { name: "Next page", exact: true }).click();
  }
  await expect(notePage(page, picnic, 1)).toBeVisible();
  const sticker = page.getByRole("button", { name: `Note: ${title}` });
  await expect(sticker).toBeVisible();
  await expectOnAnotherDevice.poll(() => inkPixels(page, sticker)).toBeGreaterThan(20);
  await saveScreenshot(page, testInfo, "notebook-note-sticker-with-ink");
});

test("opens a note stuck on a page in another space's notebook in its own space's notebook", {
  tag: oneViewport,
}, async ({ page }) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const recipes = `Recipes ${Date.now()}`;
  await newNote(page, recipes);
  const elsewhere = await createSpaceOfItsOwn(page);
  await openNotebookOf(page, elsewhere);
  const menu = `Menu ${Date.now()}`;
  await newNote(page, menu);

  await stickOnNotebookPage(page, notePage(page, menu, 1), recipes, space);
  await page.getByRole("button", { name: `Note: ${recipes}` }).click();

  await expect(notebookLayer(page, space)).toBeVisible();
  await expect(notePage(page, recipes, 1)).toBeVisible();
});

test(
  "opens the task under a note from the note's first page",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwn(page);
    const task = await addTask(page, `Wrap presents ${Date.now()}`);
    await openNotebookOf(page, space);
    const title = `Birthday ${Date.now()}`;
    await newNote(page, title);

    await openSpace(page, space);
    await openTaskDetails(page, task);
    await page.getByLabel("Put it under another task").fill(title);
    await page.getByRole("button", { name: `Put under “${title}”` }).click();
    await expect(page.getByText(`Under “${title}”`)).toBeVisible();
    await saved(page);
    await page.getByRole("button", { name: `Open “${title}”` }).click();

    await expect(notebookLayer(page, space)).toBeVisible();
    await expect(notePage(page, title, 1)).toBeVisible();
    await stickerOf(page, task).click();
    await openDetails(page, task);
    await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(task);
    await saveScreenshot(page, testInfo, "notebook-task-under-note");
  },
);

test("deletes an empty page without asking, takes a note out, moves it, opens it in its new space and deletes it", {
  tag: oneViewport,
}, async ({ page }) => {
  const space = await openSpaceOfItsOwn(page);
  const task = await addTask(page, `Garden ${Date.now()}`);
  const elsewhere = await createSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const title = `Seeds ${Date.now()}`;
  await newNote(page, title);

  await addNotePage(page);
  await expect(notePage(page, title, 2)).toBeVisible();
  await chooseFromNoteMenu(page, "Delete this page");
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete it" })).toBeHidden();
  await noteMenu(page).click();
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Delete this page" })).toBeHidden();

  await chooseFromNoteMenu(page, "Put under another item");
  await page.getByLabel("Put it under a task or note").fill(task);
  await page.getByRole("button", { name: `Put under “${task}”` }).click();
  await page.getByRole("button", { name: `Take it out of “${task}”` }).click();
  await expect(page.getByText(`Under “${task}”`)).toBeHidden();
  await chooseFromNoteMenu(page, "Move to another space");
  await page.getByRole("button", { name: `Move to ${elsewhere}` }).click();
  await expect(notePage(page, title, 1)).toBeHidden();
  await saved(page);

  await openNotebookOf(page, elsewhere);
  await expect(notePage(page, title, 1)).toBeVisible();

  await chooseFromNoteMenu(page, "Delete note");
  const question = page.getByRole("dialog", { name: `Delete “${title}”?` });
  await expect(question).toContainText("Its pages go with it.");
  await question.getByRole("button", { name: "Keep it" }).click();
  await expect(question).toBeHidden();
  await expect(notePage(page, title, 1)).toBeVisible();
  await chooseFromNoteMenu(page, "Delete note");
  await question.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(notePage(page, title, 1)).toBeHidden();
  await expectOnFreshPage(page);
  await saved(page);
});

test("opens a space's notebook on a fresh page, which makes nothing until something is put on it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  if (testInfo.project.name !== "phone") {
    await expect(page.getByRole("button", { name: "Add page", exact: true })).toBeDisabled();
  }
  await expect(page.getByRole("button", { name: "New note" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Capture", exact: true })).toBeHidden();
  await saveScreenshot(page, testInfo, "notebook-fresh-page");

  await page.reload();
  await upToDate(page);
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  await expect(page.getByRole("button", { name: "Previous page" }).first()).toBeDisabled();

  await typeOn(page, freshPage(page), "Seed swap on Saturday");
  await expect(noteMenu(page)).toBeEnabled();
  await chooseFromNoteMenu(page, "Rename");
  const titleField = page.getByRole("textbox", { name: "Note title" });
  await expect(titleField).toHaveValue("");
  await expect(titleField).toHaveAttribute("placeholder", /^Note, /);
  const title = (await titleField.getAttribute("placeholder")) ?? "";
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await renameNote(page, "Seeds");
  await expect(notePage(page, "Seeds", 1)).toBeVisible();
  await renameNote(page, "");
  await expect(titleField).toBeHidden();
  await putNotebookBack(page);
  await openNotebookOf(page, space);
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(page.getByText(/^Page 1 of 2( · swipe to turn)?$/)).toBeVisible();
  await page.getByRole("button", { name: "Next page", exact: true }).first().click();
  await expectOnFreshPage(page);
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
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const title = `Garden plans ${Date.now()}`;
  await newNote(page, title, "East bed: tomatoes");
  await putNotebookBack(page);

  await openNotebookOf(page, space);
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(noteMenu(page)).toBeEnabled();
  await saveScreenshot(page, testInfo, "notebook-changed-today");

  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  await page.getByRole("button", { name: "Previous page" }).first().click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await page.getByRole("button", { name: "Next page", exact: true }).first().click();
  await expectOnFreshPage(page);

  const other = await page.context().newPage();
  await other.goto("/");
  await upToDate(other);
  await openNotebookOf(other, space);
  await expectOnAnotherDevice(notePage(other, title, 1)).toBeVisible();
});

test("prints a note's head on its first page and a fresh page's, and beside the page, the next page's edge, or the back cover after the fresh page at the end", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const headOn = (sheet: Locator) => sheet.getByText(new RegExp(`^${space} · `));
  await expectOnFreshPage(page);
  await expect(headOn(freshPage(page))).toBeVisible();
  await saveScreenshot(page, testInfo, "notebook-head-fresh-page");

  await typeOn(page, freshPage(page), "Seed swap on Saturday");
  await chooseFromNoteMenu(page, "Rename");
  const untitled =
    (await page.getByRole("textbox", { name: "Note title" }).getAttribute("placeholder")) ?? "";
  await page.getByRole("button", { name: "Cancel" }).click();
  const untitledPage = notePage(page, untitled, 1);
  await expect(untitledPage.getByText(untitled, { exact: true })).toBeVisible();
  await expect(untitledPage.getByText(space, { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "notebook-head-untitled-note");

  const first = `Garden plans ${Date.now()}`;
  await newNote(page, first, "East bed");
  await expect(page.getByText(first, { exact: true })).toBeVisible();
  await expect(headOn(notePage(page, first, 1))).toBeVisible();
  await chooseGuides(page, "Dotted");
  await addNotePage(page);
  await expect(notePage(page, first, 2)).toBeVisible();
  await expect(headOn(notePage(page, first, 2))).toBeHidden();
  const second = `Seed swap ${Date.now()}`;
  await newNote(page, second, "Saturday");
  await expect(page.getByText(second, { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "notebook-head");

  const turn = page.getByRole("button", { name: "Turn to the next page" });
  if (testInfo.project.name === "phone") {
    await page.getByRole("button", { name: "Previous page" }).click();
    await expect(notePage(page, first, 2)).toBeVisible();
  } else {
    await putNotebookBack(page);
    const previous = page.getByRole("toolbar", { name: "The notebook" }).getByRole("button", {
      name: "Previous page",
    });
    await previous.click();
    await expect(notePage(page, first, 2)).toBeVisible();
    await page.getByRole("button", { name: "Give the notebook the whole width" }).click();
    await expect(page.getByText(second, { exact: true })).toBeVisible();
  }
  await expect(turn).toBeVisible();
  await saveScreenshot(page, testInfo, "notebook-next-page-edge");

  await turn.click();
  await expect(notePage(page, second, 1)).toBeVisible();
  await turn.click();
  await expectOnFreshPage(page);
  await expect(turn).toHaveCount(0);
  await saveScreenshot(page, testInfo, "notebook-back-cover");
});
