import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { memberOfItsOwn } from "./google-calendar";
import {
  newNote,
  notePage,
  openNotebookOf,
  openSpaceOfItsOwnAsNotebookMember,
  saved,
  upToDate,
} from "./notes";
import { saveScreenshot } from "./screenshot";
import { housemate, notebookMembers, signIn } from "./sign-in";
import {
  addTask,
  bundleBuildTimeout,
  createSpaceOfItsOwn,
  openSpace,
  pageTitle,
  stickerOf,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 120_000);
});

function noteStickerOf(page: Page, title: string) {
  return page.getByRole("button", { name: `Note: ${title}` });
}

function stuckHere(page: Page) {
  return page.getByRole("list", { name: "Stuck on this page" });
}

async function stickHere(page: Page, kind: "task" | "note", title: string, elsewhere = "") {
  await page.getByRole("button", { name: "Stick something here" }).click();
  await page.getByLabel("Find something to stick here").fill(title);
  await page.getByRole("button", { name: `Stick ${kind} “${title}”${elsewhere}` }).click();
  await expect(stuckHere(page).getByRole("button", { name: `Take off “${title}”` })).toBeVisible();
  await page.getByRole("button", { name: "Done sticking" }).click();
}

test("sticks a task and a note on a note's page and on a task's body page, which another device sees, opens them, and takes one off without changing it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
  const task = await addTask(page, `Buy wrapping paper ${Date.now()}`);
  const otherTask = await addTask(page, `Order the cake ${Date.now()}`);
  await openNotebookOf(page, space);
  const recipes = `Recipes ${Date.now()}`;
  await newNote(page, recipes);
  const ideas = `Gift ideas ${Date.now()}`;
  await newNote(page, ideas);

  await stickHere(page, "task", task);
  await stickHere(page, "note", recipes);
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
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(task);
  await page.getByRole("button", { name: "Close" }).click();
  await noteStickerOf(page, recipes).click();
  await expect(notePage(page, recipes, 1)).toBeVisible();

  await openSpace(page, space);
  await stickerOf(page, task).click();
  await expect(pageTitle(page)).toHaveText(task);
  await stickHere(page, "note", ideas);
  await stickHere(page, "task", otherTask);
  await expect(noteStickerOf(page, ideas)).toBeVisible();
  await expect(stickerOf(page, otherTask)).toBeVisible();
  await saved(page);
  await saveScreenshot(page, testInfo, "references-on-task-page");

  await noteStickerOf(page, ideas).click();
  await expect(notePage(page, ideas, 1)).toBeVisible();
  await expect(stickerOf(page, task)).toBeVisible();
  await page.getByRole("button", { name: "Stick something here" }).click();
  await page.getByLabel("Find something to stick here").fill("o");
  await saveScreenshot(page, testInfo, "references-panel");
  await stuckHere(page)
    .getByRole("button", { name: `Take off “${recipes}”` })
    .click();
  await expect(noteStickerOf(page, recipes)).toBeHidden();
  await expect(stuckHere(page).getByRole("button", { name: `Take off “${task}”` })).toBeVisible();
  await page.getByRole("button", { name: "Done sticking" }).click();
  await saved(page);
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(page, recipes, 1)).toBeVisible();
});

test("shows a reference to a note only its owner sees hidden to someone else on a shared task's body page", async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, memberOfItsOwn(notebookMembers, testInfo));
  await upToDate(page);
  const shared = `Shared ${randomUUID().slice(0, 8)}`;
  await page.getByRole("tab", { name: "Tasks" }).click();
  await page.getByRole("button", { name: "Spaces", exact: true }).click();
  await page.getByLabel("New space's name").fill(shared);
  await page.getByRole("button", { name: "Create shared" }).click();
  await expect(page.getByRole("button", { name: `Open ${shared}` })).toBeVisible();
  await page.getByRole("button", { name: "Hide spaces" }).click();
  const own = await createSpaceOfItsOwn(page);
  await openNotebookOf(page, own);
  const note = `Surprise party plans ${Date.now()}`;
  await newNote(page, note);
  await openSpace(page, shared);
  const task = await addTask(page, `Book the hall ${Date.now()}`);

  await stickerOf(page, task).click();
  await stickHere(page, "note", note, ` in ${own}`);
  await expect(noteStickerOf(page, note)).toBeVisible();
  await saved(page);

  const theirs = await (await browser.newContext({ ...testInfo.project.use })).newPage();
  await signIn(theirs, housemate);
  await upToDate(theirs);
  await openSpace(theirs, shared);
  await stickerOf(theirs, task).click();
  await expect(pageTitle(theirs)).toHaveText(task);
  await expectOnAnotherDevice(theirs.getByRole("button", { name: "Note, hidden" })).toBeVisible();
  await expect(noteStickerOf(theirs, note)).toBeHidden();
  await theirs.getByRole("button", { name: "Stick something here" }).click();
  await expect(theirs.getByText("Nothing is stuck on this page.")).toBeVisible();
  await theirs.getByLabel("Find something to stick here").fill(note);
  await expect(theirs.getByText(`Nothing else to stick matches “${note}”.`)).toBeVisible();
  await theirs.getByRole("button", { name: "Done sticking" }).click();
  await saveScreenshot(theirs, testInfo, "references-hidden");
});

test("keeps a reference to a task in an archived space on the page, and doesn't take it off", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
  const elsewhere = await createSpaceOfItsOwn(page);
  await openSpace(page, elsewhere);
  const task = await addTask(page, `Fix the fence ${Date.now()}`);
  await openNotebookOf(page, space);
  const note = `Garden ${Date.now()}`;
  await newNote(page, note);
  await stickHere(page, "task", task, ` in ${elsewhere}`);
  await saved(page);

  await page.getByRole("tab", { name: "Tasks" }).click();
  await page.getByRole("button", { name: "Spaces", exact: true }).click();
  await page.getByRole("button", { name: `Archive ${elsewhere}` }).click();
  await saved(page);
  await page.getByRole("tab", { name: "Notebook" }).click();

  await expect(notePage(page, note, 1)).toBeVisible();
  await expect(page.getByRole("button", { name: `Task: ${task}, archived` })).toBeVisible();
  await page.getByRole("button", { name: "Stick something here" }).click();
  await expect(stuckHere(page).getByRole("button", { name: `Take off “${task}”` })).toBeDisabled();
});
