import { expect, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { saveScreenshot } from "./screenshot";
import {
  addTask,
  bundleBuildTimeout,
  openSpace,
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

test("lists a space's tasks in the order they were added", { tag: oneViewport }, async ({
  page,
}) => {
  const first = await addTask(page);
  const second = await addTask(page);

  const titles = await page
    .getByRole("list", { name: space })
    .getByRole("listitem")
    .allTextContents();
  expect(titles).toEqual([first, second]);
});

test("edits a task's title, description and date, on this device and another", {
  tag: oneViewport,
}, async ({ page }) => {
  const title = await addTask(page);
  const other = await sameMemberOnAnotherDevice(page, space);
  const renamed = `${title} renamed`;

  await taskRow(page, title).click();
  await page.getByLabel("Title").fill(renamed);
  await page.getByLabel("Description").fill("From the corner shop");
  await page.getByLabel("Date").fill("2026-11-20");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(viewTitle(page)).toHaveText(renamed);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(taskRow(page, renamed)).toBeVisible();
  await expectOnAnotherDevice(taskRow(other, renamed)).toBeVisible();
  await taskRow(other, renamed).click();
  await expectOnAnotherDevice(other.getByLabel("Description")).toHaveValue("From the corner shop");
  await expectOnAnotherDevice(other.getByLabel("Date")).toHaveValue("2026-11-20");
});

test("keeps a rename made on another device while the task is open here", {
  tag: oneViewport,
}, async ({ page }) => {
  const title = await addTask(page);
  const other = await sameMemberOnAnotherDevice(page, space);
  const renamed = `${title} renamed`;
  await taskRow(page, title).click();
  await taskRow(other, title).click();

  await other.getByLabel("Title").fill(renamed);
  await other.getByRole("button", { name: "Save" }).click();
  await expectOnAnotherDevice(page.getByLabel("Title")).toHaveValue(renamed);
  await page.getByLabel("Date").fill("2026-11-20");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page.getByLabel("Title")).toHaveValue(renamed);
  await expect(page.getByLabel("Date")).toHaveValue("2026-11-20");
  await expectOnAnotherDevice(other.getByLabel("Title")).toHaveValue(renamed);
  await expectOnAnotherDevice(other.getByLabel("Date")).toHaveValue("2026-11-20");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(taskRow(page, renamed)).toBeVisible();
});

test("won't save a blank title or a date that isn't a day", { tag: oneViewport }, async ({
  page,
}) => {
  const title = await addTask(page);
  await taskRow(page, title).click();

  await page.getByLabel("Title").fill("  ");
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Date").fill("tomorrow");

  await expect(page.getByText("A date is a day, as in 2026-11-17.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
});

test("lists tasks dated today under Today", { tag: oneViewport }, async ({ page }, testInfo) => {
  const title = await addTask(page);
  await taskRow(page, title).click();
  await page.getByLabel("Date").fill(await todayInBrowser(page));
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "All lists" }).click();

  const today = page.getByRole("list", { name: "Today" });
  await expect(today.getByRole("button", { name: title })).toBeVisible();
  await saveScreenshot(page, testInfo, "tasks-view");
  await page.getByRole("button", { name: "Hide all lists" }).click();
  await expect(today).toBeHidden();
  await page.getByRole("button", { name: "All lists" }).click();
  await today.getByRole("button", { name: title }).click();
  await expect(page.getByLabel("Title")).toHaveValue(title);
});

test(
  "moves a task to the end of another space's list",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const title = await addTask(page);
    await taskRow(page, title).click();

    await page
      .getByRole("button", { name: /^Move to Personal/ })
      .first()
      .click();
    await page.getByRole("button", { name: "Close" }).click();

    await expect(taskRow(page, title)).toBeHidden();
    await openSpace(page, "Personal");
    await expect(taskRow(page, title)).toBeVisible();
    await saveScreenshot(page, testInfo, "moved-task");
  },
);

test("deletes a task after asking, on this device and another", { tag: oneViewport }, async ({
  page,
}) => {
  const title = await addTask(page);
  const other = await sameMemberOnAnotherDevice(page, space);
  await expect(taskRow(other, title)).toBeVisible();
  await taskRow(page, title).click();

  await page.getByRole("button", { name: "Delete task" }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByLabel("Title")).toHaveValue(title);
  await page.getByRole("button", { name: "Delete task" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();

  await expect(taskRow(page, title)).toBeHidden();
  await expectOnAnotherDevice(taskRow(other, title)).toBeHidden();
});
