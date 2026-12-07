import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { openCard } from "./moving";
import { saveScreenshot } from "./screenshot";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  openSpace,
  openSpaceOfItsOwn,
  sameMemberOnAnotherDevice,
  taskRow,
  todayInBrowser,
} from "./tasks";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 90_000);
  space = await openSpaceOfItsOwn(page);
});

function namesIn(page: Page, list: string) {
  return page.getByRole("list", { name: list }).getByRole("listitem").allTextContents();
}

/** Drags the row of the task `title` with the mouse until its middle is over the top of the row of
 *  the task `onto`, saving a screenshot named `held` while it's held there, then lets it go. */
async function dragRow(page: Page, title: string, onto: string, held?: string) {
  const from = await boxOf(taskRow(page, title));
  const to = await boxOf(taskRow(page, onto));
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, to.y, { steps: 10 });
  if (held) await saveScreenshot(page, test.info(), held);
  await page.mouse.up();
}

test("adds a task at the end of its space's list, and won't add a blank one", async ({
  page,
}, testInfo) => {
  await expect(page.getByRole("button", { name: "Add task" })).toBeDisabled();
  await page.getByRole("textbox", { name: "New task", exact: true }).fill("   ");
  await expect(page.getByRole("button", { name: "Add task" })).toBeDisabled();

  const first = await addTask(page, `Water the plants ${Date.now()}`);
  const second = await addTask(page, `Feed the cat ${Date.now()}`);

  await expect.poll(() => namesIn(page, space)).toEqual([first, second]);
  await saveScreenshot(page, testInfo, "space-list");
});

test("moves a task in its list by dragging it, where it stays after a reload and on another device", async ({
  page,
}) => {
  const first = await addTask(page, `Water the plants ${Date.now()}`);
  const second = await addTask(page, `Feed the cat ${Date.now()}`);
  const third = await addTask(page, `Take the bins out ${Date.now()}`);
  const other = await sameMemberOnAnotherDevice(page, space);

  await dragRow(page, third, first, "moving-in-list");

  await expect.poll(() => namesIn(page, space)).toEqual([third, first, second]);
  await expect(page.getByLabel("Title")).toBeHidden();
  await saved(page);
  await expectOnAnotherDevice.poll(() => namesIn(other, space)).toEqual([third, first, second]);
  await page.reload();
  await upToDate(page);
  await openSpace(page, space);
  await expect.poll(() => namesIn(page, space)).toEqual([third, first, second]);

  await dragRow(page, third, second);

  await expect.poll(() => namesIn(page, space)).toEqual([first, third, second]);
  await expectOnAnotherDevice.poll(() => namesIn(other, space)).toEqual([first, third, second]);
});

test("lists a space's tasks for today in Today in the order of its list", {
  tag: oneViewport,
}, async ({ page }) => {
  const today = await todayInBrowser(page);
  const first = await addTask(page, `Water the plants ${Date.now()}`);
  const second = await addTask(page, `Feed the cat ${Date.now()}`);
  for (const title of [first, second]) {
    await taskRow(page, title).click();
    await page.getByLabel("Date").fill(today);
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("button", { name: "Close" }).click();
  }
  await dragRow(page, second, first);
  await expect
    .poll(() => namesIn(page, space))
    .toEqual([
      expect.stringMatching(new RegExp(`^${second}`)),
      expect.stringMatching(new RegExp(`^${first}`)),
    ]);
  await saved(page);

  await openCard(page, "Today");

  const names = await namesIn(page, "Tasks");
  const at = (title: string) => names.findIndex((name) => name.startsWith(title));
  expect(at(second)).toBeGreaterThanOrEqual(0);
  expect(at(first)).toBe(at(second) + 1);
});
