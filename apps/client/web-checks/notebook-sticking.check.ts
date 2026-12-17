import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { connectAtFakeGoogle } from "./google-calendar";
import {
  blankSticker,
  doubleTapThePaper,
  expectOnFreshPage,
  freshPage,
  noteMenu,
  openNotebookOf,
  stickList,
  tapThePaper,
} from "./notes";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  createSpaceOfItsOwn,
  openApp,
  openSpace,
  openSpaceOfItsOwn,
  stickerOf,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

function choice(page: Page, name: string) {
  return stickList(page).getByRole("menuitem", { name, exact: true });
}

test("sticks a task with a double tap on a notebook page's paper, makes a new one when nothing fits, and makes nothing when it's dropped", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  const compost = `Buy compost ${Date.now()}`;
  await addTask(page, compost);
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  const sheet = freshPage(page);

  await doubleTapThePaper(page, sheet, { x: 0.5, y: 0.3 });
  await expect(choice(page, compost)).toBeVisible();
  const tapped = await boxOf(sheet);
  const blank = await boxOf(blankSticker(page));
  expect(blank.y + blank.height / 2).toBeCloseTo(tapped.y + tapped.height * 0.3, -1);
  await saveScreenshot(page, testInfo, "notebook-sticking-blank");
  await page.keyboard.type("compost");
  await expect(choice(page, compost)).toBeVisible();
  await expect(choice(page, "New task “compost”")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(stickerOf(page, compost)).toBeVisible();
  await expect(blankSticker(page)).toHaveCount(0);
  await expect(noteMenu(page)).toBeEnabled();

  const bulbs = `Plant bulbs ${Date.now()}`;
  await doubleTapThePaper(page, sheet, { x: 0.5, y: 0.5 });
  await page.keyboard.type(bulbs);
  await expect(choice(page, `New task “${bulbs}”`)).toBeVisible();
  await expect(choice(page, `New note “${bulbs}”`)).toBeVisible();
  await expect(choice(page, `New event “${bulbs}”…`)).toHaveCount(0);
  await saveScreenshot(page, testInfo, "notebook-sticking-nothing-fits");
  await choice(page, `New task “${bulbs}”`).click();
  await expect(stickerOf(page, bulbs)).toBeVisible();

  await doubleTapThePaper(page, sheet, { x: 0.5, y: 0.7 });
  await page.keyboard.type("Never mind");
  await page.keyboard.press("Escape");
  await expect(blankSticker(page)).toHaveCount(0);
  await doubleTapThePaper(page, sheet, { x: 0.5, y: 0.7 });
  await page.keyboard.press("Backspace");
  await expect(blankSticker(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Task: Never mind/ })).toHaveCount(0);
  await saved(page);
});

test(
  "turns a line typed as a task on a notebook page into a blank sticker with its words, which makes a new task, and / Stick something into an empty one",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwn(page);
    await openNotebookOf(page, space);
    await expectOnFreshPage(page);
    const sheet = freshPage(page);
    const seeds = `Sow seeds ${Date.now()}`;

    await tapThePaper(page, sheet, { x: 0.5, y: 0.3 });
    await page.keyboard.type(`[ ] ${seeds}`);
    await expect(blankSticker(page)).toBeFocused();
    await expect(blankSticker(page)).toHaveValue(seeds);
    await expect(stickList(page).getByText(`Make it in ${space}`, { exact: false })).toBeVisible();
    await saveScreenshot(page, testInfo, "notebook-sticking-task-line");
    await page.keyboard.press("Enter");
    await expect(stickerOf(page, seeds)).toBeVisible();
    await expect(page.getByRole("button", { name: seeds, exact: true })).toHaveCount(0);

    await tapThePaper(page, sheet, { x: 0.5, y: 0.6 });
    await page.keyboard.type("/stick");
    await page
      .getByRole("menu", { name: "Turn into", exact: true })
      .getByRole("menuitem", { name: "Stick something" })
      .click();
    await expect(blankSticker(page)).toBeFocused();
    await expect(blankSticker(page)).toHaveValue("");
    await expect(choice(page, seeds)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(blankSticker(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "/stick", exact: true })).toHaveCount(0);
    await saved(page);
  },
);

test(
  "makes an event from a blank sticker in a space with a Google calendar, asking its time first",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    test.setTimeout(bundleBuildTimeout + 150_000);
    await openApp(page);
    await connectAtFakeGoogle(page, /^Continue as /);
    const space = await createSpaceOfItsOwn(page);
    await openSpace(page, space);
    await openNotebookOf(page, space);
    await expectOnFreshPage(page);
    const picnic = `Picnic ${Date.now()}`;

    await doubleTapThePaper(page, freshPage(page), { x: 0.5, y: 0.3 });
    await page.keyboard.type(picnic);
    const newEvent = choice(page, `New event “${picnic}”…`);
    await expect(newEvent).toBeVisible({ timeout: 30_000 });
    await newEvent.click();
    const asking = page.getByRole("dialog", { name: "When it happens" });
    await expect(asking).toBeVisible();
    await expect(asking.getByLabel("Starts at")).not.toHaveValue("");
    await saveScreenshot(page, testInfo, "notebook-sticking-event-time");
    await asking.getByRole("button", { name: "Stick it here" }).click();
    await expect(asking).toBeHidden();
    await expect(page.getByRole("button", { name: `Event: ${picnic}` })).toBeVisible();
    await expect(blankSticker(page)).toHaveCount(0);
    await saved(page);
  },
);
