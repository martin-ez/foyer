import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import {
  freshPage,
  newNote,
  notePage,
  openNotebookOf,
  stickHere,
  stickingSheet,
  stickOnNotebookPage,
  stuckHere,
} from "./notes";
import { saveScreenshot } from "./screenshot";
import { housemate, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  archiveSpace,
  bundleBuildTimeout,
  closeItem,
  createSpace,
  createSpaceOfItsOwn,
  openDetails,
  openSpace,
  openSpaceOfItsOwn,
  stickerOf,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 120_000);
});

function noteStickerOf(page: Page, title: string) {
  return page.getByRole("button", { name: `Note: ${title}` });
}

test("sticks a task on a fresh page, which makes its note, and a note on it and a task on that note's page, which another device sees, opens them, and takes one off without changing it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  const task = await addTask(page, `Buy wrapping paper ${Date.now()}`);
  const otherTask = await addTask(page, `Order the cake ${Date.now()}`);
  await openNotebookOf(page, space);
  const recipes = `Recipes ${Date.now()}`;
  await newNote(page, recipes);
  const ideas = `Gift ideas ${Date.now()}`;
  await newNote(page, ideas, () => stickHere(page, freshPage(page), "task", task));

  await stickHere(page, notePage(page, ideas, 1), "note", recipes);
  await expect(stickerOf(page, task)).toBeVisible();
  await expect(noteStickerOf(page, recipes)).toBeVisible();
  await saved(page);
  await saveScreenshot(page, testInfo, "references-on-note-page");

  const other = await page.context().newPage();
  await other.goto("/");
  await upToDate(other);
  await openNotebookOf(other, space);
  await expect(notePage(other, ideas, 1)).toBeVisible();
  await expectOnAnotherDevice(stickerOf(other, task)).toBeVisible();
  await expect(noteStickerOf(other, recipes)).toBeVisible();

  await stickerOf(page, task).click();
  await openDetails(page, task);
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(task);
  await closeItem(page, task);
  await noteStickerOf(page, recipes).click();
  await expect(notePage(page, recipes, 1)).toBeVisible();
  await stickHere(page, notePage(page, recipes, 1), "task", otherTask);
  await expect(stickerOf(page, otherTask)).toBeVisible();
  await saved(page);
  await saveScreenshot(page, testInfo, "references-on-another-note");
  await page.getByRole("button", { name: "Next page", exact: true }).click();

  await expect(notePage(page, ideas, 1)).toBeVisible();
  await expect(stickerOf(page, task)).toBeVisible();
  await stickOnNotebookPage(page, notePage(page, ideas, 1));
  await stickingSheet(page)
    .getByRole("textbox", { name: "Find something to stick here" })
    .fill("o");
  await saveScreenshot(page, testInfo, "references-panel");
  await stuckHere(page)
    .getByRole("button", { name: `Take off “${recipes}”` })
    .click();
  await expect(noteStickerOf(page, recipes)).toBeHidden();
  await expect(stuckHere(page).getByRole("button", { name: `Take off “${task}”` })).toBeVisible();
  await stickingSheet(page).getByRole("button", { name: "Close" }).click();
  await saved(page);
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(page, recipes, 1)).toBeVisible();
  await expect(stickerOf(page, otherTask)).toBeVisible();
});

test(
  "shows a reference to a note only its owner sees hidden to someone else on a shared note's page",
  { tag: oneViewport },
  async ({ page, browser }, testInfo) => {
    await signIn(page);
    await upToDate(page);
    const shared = `Shared ${randomUUID().slice(0, 8)}`;
    await createSpace(page, shared, "shared");
    const own = await createSpaceOfItsOwn(page);
    await openNotebookOf(page, own);
    const note = `Surprise party plans ${Date.now()}`;
    await newNote(page, note);
    await openNotebookOf(page, shared);
    const hall = `Book the hall ${Date.now()}`;

    await newNote(page, hall, () =>
      stickHere(page, freshPage(page), "note", note, { elsewhere: ` in ${own}` }),
    );
    await expect(noteStickerOf(page, note)).toBeVisible();
    await saved(page);

    const theirs = await (await browser.newContext({ ...testInfo.project.use })).newPage();
    await signIn(theirs, housemate);
    await upToDate(theirs);
    await openNotebookOf(theirs, shared);
    await expect(notePage(theirs, hall, 1)).toBeVisible();
    await expectOnAnotherDevice(theirs.getByRole("button", { name: "Note, hidden" })).toBeVisible();
    await expect(noteStickerOf(theirs, note)).toBeHidden();
    await stickOnNotebookPage(theirs, notePage(theirs, hall, 1));
    await expect(theirs.getByText("Nothing is stuck on this page.")).toBeVisible();
    await theirs.getByLabel("Find something to stick here").fill(note);
    await expect(theirs.getByText(`Nothing else to stick matches “${note}”.`)).toBeVisible();
    await theirs
      .getByRole("dialog", { name: "Stick on this page" })
      .getByRole("button", { name: "Close" })
      .click();
    await saveScreenshot(theirs, testInfo, "references-hidden");
  },
);

test("keeps a reference to a task in an archived space on the page, and doesn't take it off", {
  tag: oneViewport,
}, async ({ page }) => {
  const space = await openSpaceOfItsOwn(page);
  const elsewhere = await createSpaceOfItsOwn(page);
  await openSpace(page, elsewhere);
  const task = await addTask(page, `Fix the fence ${Date.now()}`);
  await openNotebookOf(page, space);
  const note = `Garden ${Date.now()}`;
  await newNote(page, note);
  await stickHere(page, notePage(page, note, 1), "task", task, { elsewhere: ` in ${elsewhere}` });
  await saved(page);

  await archiveSpace(page, elsewhere);
  await saved(page);
  await openNotebookOf(page, space);

  await expect(notePage(page, note, 1)).toBeVisible();
  await expect(page.getByRole("button", { name: `Task: ${task}, archived` })).toBeVisible();
  await stickOnNotebookPage(page, notePage(page, note, 1));
  await expect(stuckHere(page).getByRole("button", { name: `Take off “${task}”` })).toBeDisabled();
});
