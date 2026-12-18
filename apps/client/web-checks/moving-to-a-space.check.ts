import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { openToday, openWeekdayPage, weekdayDateInBrowser } from "./calendar-pages";
import {
  addCapturedEvent,
  captureEvent,
  captureField,
  closeCapture,
  openCapture,
  pickDay,
  pickSpace,
} from "./capture";
import { connectAtFakeGoogle } from "./google-calendar";
import { fingerOn, middleOf } from "./moving";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addDatedTask,
  addTask,
  boxOf,
  bundleBuildTimeout,
  closeItem,
  createSpaceOfItsOwn,
  itemGone,
  listLines,
  lyingStill,
  openApp,
  openDetails,
  openSpace,
  sameMemberOnAnotherDevice,
  taskLine,
  taskRow,
  todayInBrowser,
  viewTitle,
} from "./tasks";
import { showTouchKeyboard } from "./touch-keyboard";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 120_000);
});

async function inInbox(page: Page, titles: string[]) {
  const names = await page
    .getByRole("list", { name: "Inbox" })
    .getByRole("listitem")
    .allTextContents();
  return names.filter((name) => titles.includes(name));
}

function inDay(page: Page, title: string): Locator {
  return page
    .getByRole("list", { name: "Tasks for today" })
    .getByRole("listitem")
    .filter({ hasText: title });
}

function tray(page: Page): Locator {
  return page.getByRole("group", { name: "Move to a space" });
}

function message(page: Page, said: string): Locator {
  return page.getByRole("status").filter({ hasText: said });
}

async function liftRow(page: Page, title: string) {
  let row = await boxOf(taskRow(page, title));
  await expect
    .poll(async () => {
      const was = row;
      row = await boxOf(taskRow(page, title));
      return row.x === was.x && row.y === was.y;
    })
    .toBe(true);
  const start = { x: row.x + row.width / 3, y: row.y + row.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 12, { steps: 3 });
  await expect(tray(page)).toBeVisible();
}

async function liftLine(page: Page, title: string) {
  await taskLine(page, title).hover();
  const handle = page.getByRole("button", { name: `Move ${title}, or open its menu` });
  await lyingStill(handle);
  const grip = await boxOf(handle);
  const start = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 12, { steps: 3 });
  await expect(tray(page)).toBeVisible();
}

async function carryOnto(page: Page, title: string, onto: string, screenshotOver?: string) {
  if (await taskLine(page, title).isVisible()) await liftLine(page, title);
  else await liftRow(page, title);
  const card = tray(page).getByRole("img", { name: new RegExp(`^${onto}, `) });
  let shelf = await boxOf(tray(page));
  await page.mouse.move(shelf.x + shelf.width / 2, shelf.y + shelf.height / 2, { steps: 10 });
  await expect
    .poll(
      async () => {
        shelf = await boxOf(tray(page));
        const box = await card.boundingBox();
        const shown = box !== null && box.x > shelf.x && box.x + box.width < shelf.x + shelf.width;
        if (!shown) await page.mouse.move(shelf.x + shelf.width - 4, shelf.y + shelf.height / 2);
        return shown;
      },
      { timeout: 60_000, intervals: [200] },
    )
    .toBe(true);
  const over = await boxOf(card);
  await page.mouse.move(over.x + over.width / 2, over.y + over.height / 2, { steps: 8 });
  if (screenshotOver) await saveScreenshot(page, test.info(), screenshotOver);
  await page.mouse.up();
}

test("moves a task from the Inbox to a space by dropping it on that space's card, and Undo puts it back where it was", async ({
  page,
}, testInfo) => {
  await openApp(page);
  const to = await createSpaceOfItsOwn(page);
  await openSpace(page, "Inbox");
  const first = await addTask(page, `Renew the car tax ${Date.now()}`);
  const bulbs = await addTask(page, `Light bulbs ${Date.now()}`);
  const third = await addTask(page, `Book flights ${Date.now()}`);

  await carryOnto(page, bulbs, to, "carried-over-a-space");

  await expect(message(page, `${bulbs} is in ${to}`)).toBeVisible();
  await expect(tray(page)).toBeHidden();
  const tasks = [first, bulbs, third];
  await expect.poll(() => inInbox(page, tasks)).toEqual([first, third]);
  await itemGone(page, bulbs);
  await saveScreenshot(page, testInfo, "moved-to-a-space");

  await page.getByRole("button", { name: "Undo", exact: true }).click();

  await expect.poll(() => inInbox(page, tasks)).toEqual(tasks);
  await saved(page);

  await carryOnto(page, bulbs, to);

  await expect.poll(() => inInbox(page, tasks)).toEqual([first, third]);
  await saved(page);
  const other = await sameMemberOnAnotherDevice(page, to);
  await expectOnAnotherDevice.poll(() => listLines(other, to)).toEqual([`[ ] ${bulbs}`]);
  await openSpace(page, to);
  await expect.poll(() => listLines(page, to)).toEqual([`[ ] ${bulbs}`]);
});

test("moves a task from a space's list to another space by dropping its line on that space's card", {
  tag: oneViewport,
}, async ({ page }) => {
  await openApp(page);
  const to = await createSpaceOfItsOwn(page);
  const from = await createSpaceOfItsOwn(page);
  await openSpace(page, from);
  const first = await addTask(page, `Renew the car tax ${Date.now()}`);
  const bulbs = await addTask(page, `Light bulbs ${Date.now()}`);
  await saved(page);

  await carryOnto(page, bulbs, to);

  await expect(message(page, `${bulbs} is in ${to}`)).toBeVisible();
  await expect.poll(() => listLines(page, from)).toEqual([`[ ] ${first}`]);
  await saved(page);
  await openSpace(page, to);
  await expect.poll(() => listLines(page, to)).toEqual([`[ ] ${bulbs}`]);
});

test("leaves a task where it was, saying nothing, when it's let go off its list or on the tray beside the cards", async ({
  page,
}, testInfo) => {
  await openApp(page);
  await openSpace(page, "Inbox");
  const first = await addTask(page, `Renew the car tax ${Date.now()}`);
  const bulbs = await addTask(page, `Light bulbs ${Date.now()}`);
  const third = await addTask(page, `Book flights ${Date.now()}`);

  await liftRow(page, bulbs);
  const title = await boxOf(viewTitle(page));
  await page.mouse.move(title.x + title.width / 2, title.y + title.height / 2, { steps: 10 });
  await saveScreenshot(page, testInfo, "carried-off-the-list");
  await page.mouse.up();

  const tasks = [first, bulbs, third];
  await expect(tray(page)).toBeHidden();
  await expect.poll(() => inInbox(page, tasks)).toEqual(tasks);
  await expect(taskRow(page, bulbs)).toBeVisible();

  await liftRow(page, bulbs);
  const shelf = await boxOf(tray(page));
  const last = await boxOf(tray(page).getByRole("img").last());
  const beside = { x: last.x + last.width + 24, y: last.y + last.height / 2 };
  expect(beside.x).toBeLessThan(shelf.x + shelf.width);
  await page.mouse.move(beside.x, beside.y, { steps: 10 });
  await page.mouse.up();

  await expect(tray(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeHidden();
  await expect.poll(() => inInbox(page, tasks)).toEqual(tasks);
  await saved(page);
});

/** Opens a space of the check's own whose list holds the tasks "Pack box 1" to "Pack box `count`",
 *  typed in it, shown from its top, and returns its name and the tasks' titles in order. */
async function packingList(page: Page, count: number) {
  await openApp(page);
  const space = await createSpaceOfItsOwn(page);
  await openSpace(page, space);
  const boxes = Array.from({ length: count }, (_, n) => `Pack box ${n + 1}`);
  await page.keyboard.type(`[ ] ${boxes[0]}`);
  for (const title of boxes.slice(1)) {
    await page.keyboard.press("Enter");
    await page.keyboard.type(title);
  }
  await expect(taskLine(page, boxes.at(-1) ?? "")).toBeFocused();
  await page.keyboard.press("Escape");
  await saved(page);
  await taskLine(page, boxes[0] ?? "").scrollIntoViewIfNeeded();
  await lyingStill(taskLine(page, boxes[0] ?? ""));
  return { space, boxes };
}

/** Holds what `held` finds, once it lies still, with a finger until it lifts and the spaces' tray
 *  comes up, then slides the finger to `y` and keeps holding, and returns the finger. */
async function holdAndSlide(page: Page, held: Locator, y: (tray: { y: number }) => number) {
  const finger = await fingerOn(page);
  await lyingStill(held);
  const from = middleOf(await boxOf(held));
  await finger.down(from);
  await page.waitForTimeout(600);
  await finger.move({ x: from.x, y: from.y + 24 });
  await lyingStill(tray(page));
  const to = y(await boxOf(tray(page)));
  for (let step = 1; step <= 10; step++) {
    await finger.move({ x: from.x, y: from.y + 24 + ((to - from.y - 24) * step) / 10 });
  }
  return finger;
}

/** Where the bottom of what `locator` finds lies on the screen. */
async function bottomOf(locator: Locator) {
  const box = await boxOf(locator);
  return box.y + box.height;
}

test("never puts the caret in a task a finger holds still and lets go, which would bring up a phone's keyboard", async ({
  page,
}) => {
  const { space, boxes } = await packingList(page, 3);
  const held = boxes[1] ?? "";
  const finger = await fingerOn(page);

  await finger.down(middleOf(await boxOf(taskLine(page, held))));
  await page.waitForTimeout(600);
  await finger.up();

  await expect(tray(page)).toBeHidden();
  await expect(taskLine(page, held)).not.toBeFocused();
  await expect.poll(() => listLines(page, space)).toEqual(boxes.map((box) => `[ ] ${box}`));
});

test("scrolls a long list under a task a finger holds at its foot or its top, so the task lands at either end", async ({
  page,
}, testInfo) => {
  const { space, boxes } = await packingList(page, 30);
  const held = boxes[1] ?? "";
  const last = taskLine(page, boxes[29] ?? "");

  const down = await holdAndSlide(page, taskLine(page, held), (shelf) => shelf.y - 12);
  const foot = (await boxOf(tray(page))).y;
  await expect.poll(() => bottomOf(last)).toBeLessThan(foot);
  await lyingStill(last);
  await saveScreenshot(page, testInfo, "long-list-held-at-its-foot");
  await down.up();

  await expect(tray(page)).toBeHidden();
  await expect.poll(async () => (await listLines(page, space)).at(-1)).toBe(`[ ] ${held}`);
  await expect(taskLine(page, held)).not.toBeFocused();

  const top = await bottomOf(viewTitle(page));
  const first = taskLine(page, boxes[0] ?? "");
  const up = await holdAndSlide(page, taskLine(page, held), () => top + 8);
  await expect.poll(async () => (await boxOf(first)).y).toBeGreaterThan(top);
  await lyingStill(first);
  await up.up();

  await expect(tray(page)).toBeHidden();
  await expect.poll(async () => (await listLines(page, space))[0]).toBe(`[ ] ${held}`);
  await saved(page);
});

test("scrolls a list above a touch keyboard under a task a finger holds just above it, so the task lands at the list's end", async ({
  page,
}) => {
  const { space, boxes } = await packingList(page, 14);
  const height = page.viewportSize()?.height ?? 0;
  const keyboard = Math.round(height * 0.45);
  await showTouchKeyboard(page, keyboard);
  const held = boxes[0] ?? "";

  const finger = await holdAndSlide(page, taskLine(page, held), () => height - keyboard - 10);
  await expect
    .poll(() => bottomOf(taskLine(page, boxes[13] ?? "")))
    .toBeLessThan(height - keyboard);
  await finger.up();

  await expect(tray(page)).toBeHidden();
  await expect.poll(async () => (await listLines(page, space)).at(-1)).toBe(`[ ] ${held}`);
  await saved(page);
});

test("scrolls the Inbox under a row a finger holds at its foot, so the row lands at the Inbox's end", async ({
  page,
}) => {
  await openApp(page);
  await openSpace(page, "Inbox");
  const rows = Array.from({ length: 22 }, (_, n) => `Return parcel ${n + 1}`);
  await openCapture(page);
  for (const row of rows) {
    await captureField(page).fill(row);
    await captureField(page).press("Enter");
    await expect(captureField(page)).toHaveValue("");
  }
  await closeCapture(page);
  await expect.poll(() => inInbox(page, rows)).toEqual(rows);
  await saved(page);
  await taskRow(page, rows[0] ?? "").scrollIntoViewIfNeeded();
  await lyingStill(taskRow(page, rows[0] ?? ""));
  const held = rows[1] ?? "";

  const finger = await holdAndSlide(page, taskRow(page, held), (shelf) => shelf.y - 12);
  const foot = (await boxOf(tray(page))).y;
  await expect.poll(() => bottomOf(taskRow(page, rows[21] ?? ""))).toBeLessThan(foot);
  await finger.up();

  await expect(tray(page)).toBeHidden();
  await expect.poll(async () => (await inInbox(page, rows)).at(-1)).toBe(held);
  await saved(page);
});

test("moves a task from a day's list to another space, where the list still shows it", async ({
  page,
}) => {
  await signIn(page);
  await upToDate(page);
  const from = await createSpaceOfItsOwn(page);
  const to = await createSpaceOfItsOwn(page);
  await openSpace(page, from);
  const bins = await addDatedTask(page, await todayInBrowser(page), {
    title: `Bins out ${Date.now()}`,
  });
  await openToday(page);

  await carryOnto(page, bins, to);

  await expect(message(page, `${bins} is in ${to}`)).toBeVisible();
  await expect(inDay(page, bins)).toContainText(to);
});

test("leaves a task in a day's list where it was when it's let go over the list", async ({
  page,
}) => {
  await signIn(page);
  await upToDate(page);
  const from = await createSpaceOfItsOwn(page);
  await openSpace(page, from);
  const bins = await addDatedTask(page, await todayInBrowser(page), {
    title: `Bins out ${Date.now()}`,
  });
  await openToday(page);

  await liftRow(page, bins);
  await page.mouse.up();

  await expect(tray(page)).toBeHidden();
  await expect(inDay(page, bins)).toContainText(from);
  await liftRow(page, bins);
  await page.mouse.up();
  await expect(tray(page)).toBeHidden();
});

test(
  "leaves a task holding an event in its space when it's dropped from a day's list on the Inbox, which has no Google calendar, and says why",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    await signIn(page);
    await upToDate(page);
    await connectAtFakeGoogle(page, /^Continue as /);
    await openSpace(page, "Personal");
    const party = await addDatedTask(page, await todayInBrowser(page), {
      title: `Party ${Date.now()}`,
    });
    const dinner = `Dinner ${Date.now()}`;
    await captureEvent(page);
    await page.getByLabel("Title").fill(dinner);
    const date = await weekdayDateInBrowser(page, 31, 3);
    await pickDay(page, date);
    await page.getByRole("checkbox", { name: "All day" }).click();
    await pickSpace(page, "Personal");
    await addCapturedEvent(page, dinner);
    const itsDay = await openWeekdayPage(page, 31, 3);
    await itsDay.getByRole("button", { name: `Event: ${dinner}` }).click();
    await openDetails(page, dinner);
    await page.getByLabel("Put it under a task").fill(party);
    await page.getByRole("button", { name: `Put under “${party}”` }).click();
    await closeItem(page, dinner);
    await saved(page);
    await openToday(page);

    await carryOnto(page, party, "Inbox", "carried-over-a-refusing-space");

    await expect(
      message(page, "Events go in spaces with a Google calendar, and the Inbox has none."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeHidden();
    await saveScreenshot(page, testInfo, "refused-by-a-space");
    await expect(inDay(page, party)).toContainText("Personal");
  },
);
