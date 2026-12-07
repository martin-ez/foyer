import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import {
  addTask,
  bundleBuildTimeout,
  openSpaceOfItsOwn,
  sameMemberOnAnotherDevice,
  taskRow,
  todayInBrowser,
  viewTitle,
} from "./tasks";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  space = await openSpaceOfItsOwn(page);
});

function tickBox(page: Page, title: string) {
  return page.getByRole("list", { name: space }).getByRole("checkbox", { name: `Done: ${title}` });
}

test("ticks a task in its space's list, and unticks it, on this device and another", async ({
  page,
}, testInfo) => {
  const title = await addTask(page);
  const other = await sameMemberOnAnotherDevice(page, space);
  await expect(taskRow(other, title)).toBeVisible();

  await tickBox(page, title).click();

  await expect(tickBox(page, title)).toBeChecked();
  await expectOnAnotherDevice(tickBox(other, title)).toBeChecked();
  await expect(page.getByLabel("Title")).toBeHidden();
  await saved(page);
  await saveScreenshot(page, testInfo, "ticked-row");

  await tickBox(other, title).click();

  await expect(tickBox(other, title)).not.toBeChecked();
  await expectOnAnotherDevice(tickBox(page, title)).not.toBeChecked();
});

test(
  "keeps a ticked task in its space's list, and in All lists only while Show done is on",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const title = await addTask(page);
    await tickBox(page, title).click();
    await expect(tickBox(page, title)).toBeChecked();
    await expect(taskRow(page, title)).toBeVisible();

    await page.getByRole("button", { name: "All lists" }).click();
    const list = page.getByRole("list", { name: space }).last();

    await expect(list.getByRole("button", { name: title })).toBeHidden();
    await page.getByRole("checkbox", { name: "Show done" }).click();
    await expect(list.getByRole("button", { name: title })).toBeVisible();
    await expect(list.getByRole("checkbox", { name: `Done: ${title}` })).toBeChecked();
    await saveScreenshot(page, testInfo, "show-done");

    await list.getByRole("checkbox", { name: `Done: ${title}` }).click();
    await page.getByRole("checkbox", { name: "Show done" }).click();
    await expect(list.getByRole("button", { name: title })).toBeVisible();
  },
);

test(
  "ticks a task from its full view, which leaves Today",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const title = await addTask(page);
    await taskRow(page, title).click();
    await page.getByLabel("Date").fill(await todayInBrowser(page));
    await page.getByRole("button", { name: "Save" }).click();

    await page.getByRole("checkbox", { name: "Done", exact: true }).click();

    const doneBox = page.getByRole("checkbox", { name: "Done", exact: true });
    await expect(doneBox).toBeChecked();
    await expect(viewTitle(page)).toHaveText(title);
    await saveScreenshot(page, testInfo, "ticked-task-view");
    await doneBox.click();
    await expect(doneBox).not.toBeChecked();
    await doneBox.click();
    await expect(doneBox).toBeChecked();
    await page.getByRole("button", { name: "Close" }).click();
    await expect(tickBox(page, title)).toBeChecked();
    await page.getByRole("button", { name: "All lists" }).click();
    const today = page.getByRole("list", { name: "Today" });
    await expect(today.getByRole("button", { name: title })).toBeHidden();
    await page.getByRole("checkbox", { name: "Show done" }).click();
    await expect(today.getByRole("button", { name: title })).toBeHidden();
  },
);
