import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { saveScreenshot } from "./screenshot";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  bundleBuildTimeout,
  closeDetails,
  closeItem,
  documentLine,
  itemGone,
  itemLayer,
  listLines,
  noDocumentLine,
  noneOpenInAddress,
  openDetails,
  openFromDocument,
  openFromList,
  openSpace,
  openSpaceOfItsOwn,
  openTaskDetails,
  taskLine,
  taskRow,
} from "./tasks";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  space = await openSpaceOfItsOwn(page);
});

async function addTaskUnder(page: Page, parent: string, title: string) {
  await openTaskDetails(page, parent);
  await page.getByLabel("New task under it").fill(title);
  await page.getByRole("button", { name: "Add under it" }).click();
  await closeDetails(page, parent);
  await expect(await documentLine(page, parent, title)).toBeVisible();
  await closeItem(page, parent);
}

async function openInbox(page: Page) {
  await openSpace(page, "Inbox");
  return page.getByRole("list", { name: "Inbox" });
}

test("puts a task under another and takes it out again, in and out of its document", async ({
  page,
}, testInfo) => {
  const party = await addTask(page, `Party ${Date.now()}`);
  const cake = await addTask(page, `Cake ${Date.now()}`);
  await openTaskDetails(page, cake);

  await page.getByLabel("Put it under another task").fill(party);
  await page.getByRole("button", { name: `Put under “${party}”` }).click();

  await expect(page.getByText(`Under “${party}”`)).toBeVisible();
  await page.getByRole("button", { name: `Open “${party}”` }).click();
  await expect(itemLayer(page, party)).toBeVisible();
  await expect(await documentLine(page, party, cake)).toBeVisible();
  await saveScreenshot(page, testInfo, "task-under-another");
  await closeItem(page, party);
  await closeItem(page, cake);
  await expect(taskRow(page, cake)).toBeVisible();
  await openFromList(page, party);

  await openFromDocument(page, party, cake);
  await openDetails(page, cake);
  await page.getByRole("button", { name: `Take it out of “${party}”` }).click();

  await expect(page.getByText(`Under “${party}”`)).toBeHidden();
  await closeItem(page, cake);
  await noDocumentLine(page, party, cake);
  await closeItem(page, party);
  await expect.poll(() => listLines(page, space)).toEqual([`[ ] ${party}`, `[ ] ${cake}`]);
  await saved(page);
});

test(
  "lists the tasks under a task right after it",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const party = await addTask(page, `Party ${Date.now()}`);
    const cake = `Cake ${Date.now()}`;
    await addTaskUnder(page, party, cake);

    await expect.poll(() => listLines(page, space)).toEqual([`[ ] ${party}`, `[ ] ${cake}`]);
    await taskLine(page, cake).scrollIntoViewIfNeeded();
    await saveScreenshot(page, testInfo, "nested-list");
  },
);

test("folds the items under a task in the Inbox away, remembers it after a reload, and unfolds them", async ({
  page,
}, testInfo) => {
  const list = await openInbox(page);
  const party = await addTask(page, `Party ${Date.now()}`);
  const cake = `Cake ${Date.now()}`;
  const balloons = `Balloons ${Date.now()}`;
  await addTaskUnder(page, party, cake);
  await addTaskUnder(page, party, balloons);
  await expect(list.getByRole("button", { name: cake })).toBeVisible();

  await list.getByRole("button", { name: `Hide the 2 items in ${party}` }).click();

  await expect(list.getByRole("button", { name: cake })).toBeHidden();
  await expect(list.getByRole("button", { name: balloons })).toBeHidden();
  const unfold = list.getByRole("button", { name: `Show the 2 items in ${party}` });
  await expect(unfold).toHaveText("2");

  await page.reload();
  await upToDate(page);

  await expect(unfold).toHaveText("2");
  await expect(list.getByRole("button", { name: cake })).toBeHidden();
  await saveScreenshot(page, testInfo, "folded-list");

  await unfold.click();
  await page.reload();
  await upToDate(page);

  await expect(list.getByRole("button", { name: cake })).toBeVisible();
  await expect(list.getByRole("button", { name: balloons })).toBeVisible();
});

test(
  "unfolds a folded task in the Inbox when a task is added under it or put under it",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const list = await openInbox(page);
    const party = await addTask(page, `Party ${Date.now()}`);
    const balloons = await addTask(page, `Balloons ${Date.now()}`);
    const cake = `Cake ${Date.now()}`;
    const drinks = `Drinks ${Date.now()}`;
    await addTaskUnder(page, party, cake);
    await list.getByRole("button", { name: `Hide the item in ${party}` }).click();
    await expect(list.getByRole("button", { name: cake })).toBeHidden();

    await addTaskUnder(page, party, drinks);

    await expect(list.getByRole("button", { name: drinks })).toBeVisible();
    await expect(list.getByRole("button", { name: cake })).toBeVisible();

    await list.getByRole("button", { name: `Hide the 2 items in ${party}` }).click();
    await openTaskDetails(page, balloons);
    await page.getByLabel("Put it under another task").fill(party);
    await page.getByRole("button", { name: `Put under “${party}”` }).click();
    await closeItem(page, balloons);

    await expect(list.getByRole("button", { name: balloons })).toBeVisible();
    await saveScreenshot(page, testInfo, "unfolded-for-item-put-under");
    await noneOpenInAddress(page);
    await page.reload();
    await upToDate(page);
    await expect(list.getByRole("button", { name: balloons })).toBeVisible();
  },
);

test(
  "asks before ticking a task with an open task under it",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const party = await addTask(page, `Party ${Date.now()}`);
    const cake = `Cake ${Date.now()}`;
    await addTaskUnder(page, party, cake);
    const partyBox = page.getByRole("checkbox", { name: `Done: ${party}` });
    const question = page.getByRole("dialog", { name: `Tick “${party}”?` });

    await partyBox.click();
    await expect(question).toContainText("It has an open task under it.");
    await saveScreenshot(page, testInfo, "tick-question");
    await page.mouse.click(1, 1);
    await expect(question).toBeVisible();
    await expect(partyBox).not.toBeChecked();
    await question.getByRole("button", { name: "Cancel" }).click();

    await expect(question).toBeHidden();
    await expect(partyBox).not.toBeChecked();

    await partyBox.click();
    await question.getByRole("button", { name: "Only this task" }).click();

    await expect(partyBox).toBeChecked();
    await openFromList(page, party);
    const cakeBox = itemLayer(page, party).getByRole("checkbox", { name: `Done: ${cake}` });
    await expect(cakeBox).not.toBeChecked();
    await closeItem(page, party);
    await partyBox.click();
    await expect(partyBox).not.toBeChecked();

    await partyBox.click();
    await question.getByRole("button", { name: "Tick it too" }).click();

    await expect(partyBox).toBeChecked();
    await openFromList(page, party);
    await expect(cakeBox).toBeChecked();
    await closeItem(page, party);

    await partyBox.click();
    await expect(partyBox).not.toBeChecked();
    await page.getByRole("checkbox", { name: `Done: ${party}` }).click();
    await expect(question).toBeHidden();
    await expect(partyBox).toBeChecked();
  },
);

async function deleteTaskWithItemsUnder(page: Page, title: string, answer: string) {
  await page.getByRole("button", { name: "Delete task" }).click();
  await expect(page.getByText("It has an item under it.")).toBeVisible();
  await page.getByRole("button", { name: answer }).click();
  await itemGone(page, title);
}

test("moves the tasks under a deleted task to the top of its space", { tag: oneViewport }, async ({
  page,
}) => {
  const party = await addTask(page, `Party ${Date.now()}`);
  const cake = `Cake ${Date.now()}`;
  await addTaskUnder(page, party, cake);
  await openTaskDetails(page, party);

  await deleteTaskWithItemsUnder(page, party, `Move them to the top of ${space}`);

  await expect.poll(() => listLines(page, space)).toEqual([`[ ] ${cake}`]);
  await saved(page);
});

test("moves the tasks under a deleted task up to its own parent, which unfolds in the Inbox", {
  tag: oneViewport,
}, async ({ page }) => {
  const list = await openInbox(page);
  const party = await addTask(page, `Party ${Date.now()}`);
  const food = `Food ${Date.now()}`;
  const cake = `Cake ${Date.now()}`;
  await addTaskUnder(page, party, food);
  await addTaskUnder(page, food, cake);
  await list.getByRole("button", { name: `Hide the item in ${party}` }).click();
  await openFromList(page, party);
  await openFromDocument(page, party, food);
  await openDetails(page, food);

  await deleteTaskWithItemsUnder(page, food, `Move them up to “${party}”`);

  await expect(await documentLine(page, party, cake)).toBeVisible();
  await noDocumentLine(page, party, food);
  await closeItem(page, party);
  await expect(list.getByRole("button", { name: cake })).toBeVisible();
  await saved(page);
});

test("deletes the tasks under a deleted task too", { tag: oneViewport }, async ({ page }) => {
  const party = await addTask(page, `Party ${Date.now()}`);
  const cake = `Cake ${Date.now()}`;
  await addTaskUnder(page, party, cake);
  await openTaskDetails(page, party);

  await deleteTaskWithItemsUnder(page, party, "Delete them too");

  await expect(taskLine(page, party)).toHaveCount(0);
  await expect(taskLine(page, cake)).toHaveCount(0);
  await saved(page);
});
