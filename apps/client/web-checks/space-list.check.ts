import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { openToday } from "./calendar-pages";
import { captureField, captureSheet, closeCapture, openCapture } from "./capture";
import { newNote, openNotebookOf } from "./notes";
import { saveScreenshot } from "./screenshot";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  closeItem,
  itemLayer,
  openSpace,
  openSpaceOfItsOwn,
  openTaskDetails,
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

async function dragRowOnto(page: Page, title: string, onto: string, screenshotHeld?: string) {
  const from = await boxOf(taskRow(page, title));
  const to = await boxOf(taskRow(page, onto));
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, to.y, { steps: 10 });
  if (screenshotHeld) await saveScreenshot(page, test.info(), screenshotHeld);
  await page.mouse.up();
}

test("adds a task at the end of its space's list, and won't add a blank one", async ({
  page,
}, testInfo) => {
  await openCapture(page);
  const add = captureSheet(page).getByRole("button", { name: "Add", exact: true });
  await expect(add).toBeDisabled();
  await captureField(page).fill("   ");
  await expect(add).toBeDisabled();
  await closeCapture(page);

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

  await dragRowOnto(page, third, first, "moving-in-list");

  await expect.poll(() => namesIn(page, space)).toEqual([third, first, second]);
  await expect(itemLayer(page, third)).toBeHidden();
  await saved(page);
  await expectOnAnotherDevice.poll(() => namesIn(other, space)).toEqual([third, first, second]);
  await page.reload();
  await upToDate(page);
  await openSpace(page, space);
  await expect.poll(() => namesIn(page, space)).toEqual([third, first, second]);

  await dragRowOnto(page, third, second);

  await expect.poll(() => namesIn(page, space)).toEqual([first, third, second]);
  await expectOnAnotherDevice.poll(() => namesIn(other, space)).toEqual([first, third, second]);
});

test("lists a note holding tasks at its place, and moves its tasks among themselves by dragging", async ({
  page,
}, testInfo) => {
  const first = await addTask(page, `Water the plants ${Date.now()}`);
  const cake = await addTask(page, `Order the cake ${Date.now()}`);
  const balloons = await addTask(page, `Buy balloons ${Date.now()}`);
  const last = await addTask(page, `Take the bins out ${Date.now()}`);
  const ideas = `Party ideas ${Date.now()}`;
  await openNotebookOf(page, space);
  await newNote(page, ideas);
  await openSpace(page, space);
  for (const title of [cake, balloons]) {
    await openTaskDetails(page, title);
    await page.getByLabel("Put it under another task").fill(ideas);
    await page.getByRole("button", { name: `Put under “${ideas}”` }).click();
    await expect(page.getByText(`Under “${ideas}”`)).toBeVisible();
    await closeItem(page, title);
  }

  await expect.poll(() => namesIn(page, space)).toEqual([first, last, ideas, cake, balloons]);
  await saved(page);
  await saveScreenshot(page, testInfo, "note-in-space-list");

  await dragRowOnto(page, balloons, cake);

  await expect.poll(() => namesIn(page, space)).toEqual([first, last, ideas, balloons, cake]);
  await saved(page);
});

async function touchAndDragRowOnto(page: Page, title: string, onto: string, holdStillMs: number) {
  const from = await boxOf(taskRow(page, title));
  const to = await boxOf(taskRow(page, onto));
  const x = from.x + from.width / 2;
  const start = from.y + from.height / 2;
  const touch = await page.context().newCDPSession(page);
  const finger = (y: number) => [{ x, y, id: 1 }];
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: finger(start) });
  if (holdStillMs > 0) await page.waitForTimeout(holdStillMs);
  for (let step = 1; step <= 10; step++) {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: finger(start + ((to.y - start) * step) / 10),
    });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test("moves a task in its list when a finger holds it still, then drags it, but not when it only swipes", async ({
  page,
}) => {
  const first = await addTask(page, `Water the plants ${Date.now()}`);
  const second = await addTask(page, `Feed the cat ${Date.now()}`);

  await touchAndDragRowOnto(page, second, first, 0);

  await expect(itemLayer(page, second)).toBeHidden();
  expect(await namesIn(page, space)).toEqual([first, second]);

  await touchAndDragRowOnto(page, second, first, 800);

  await expect.poll(() => namesIn(page, space)).toEqual([second, first]);
  await expect(itemLayer(page, second)).toBeHidden();
  await saved(page);
});

test("lists a space's tasks for today in Today in the order of its list", {
  tag: oneViewport,
}, async ({ page }) => {
  const today = await todayInBrowser(page);
  const first = await addTask(page, `Water the plants ${Date.now()}`);
  const second = await addTask(page, `Feed the cat ${Date.now()}`);
  for (const title of [first, second]) {
    await openTaskDetails(page, title);
    await page.getByLabel("Date", { exact: true }).fill(today);
    await page.getByRole("button", { name: "Save" }).click();
    await closeItem(page, title);
  }
  await dragRowOnto(page, second, first);
  await expect
    .poll(() => namesIn(page, space))
    .toEqual([
      expect.stringMatching(new RegExp(`^${second}`)),
      expect.stringMatching(new RegExp(`^${first}`)),
    ]);
  await saved(page);

  await openToday(page);

  const names = await namesIn(page, "Tasks");
  const at = (title: string) => names.findIndex((name) => name.startsWith(title));
  expect(at(second)).toBeGreaterThanOrEqual(0);
  expect(at(first)).toBe(at(second) + 1);
});
