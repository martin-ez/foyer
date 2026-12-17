import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { notePage, noteWithTask, openNotebookOf } from "./notes";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  closeItem,
  drag,
  itemLayer,
  openSpaceOfItsOwn,
  sameMemberOnAnotherDevice,
  stickerOf,
} from "./tasks";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  space = await openSpaceOfItsOwn(page);
});

async function taskOnANote(page: Page): Promise<{ note: string; title: string }> {
  const title = await addTask(page, `Cake ${Date.now()}`);
  const note = `Party ${Date.now()}`;
  await noteWithTask(page, space, note, title);
  await saved(page);
  return { note, title };
}

test("moves a sticker by dragging it, on this device and another", async ({ page }, testInfo) => {
  const { note, title } = await taskOnANote(page);
  const other = await sameMemberOnAnotherDevice(page, space);
  await openNotebookOf(other, space);
  await expect(notePage(other, note, 1)).toBeVisible();
  const before = await boxOf(stickerOf(other, title));

  await drag(page, stickerOf(page, title), { x: 60, y: 0 });

  await expectOnAnotherDevice
    .poll(async () => (await boxOf(stickerOf(other, title))).x)
    .toBeGreaterThan(before.x);
  await saved(page);
  await saveScreenshot(page, testInfo, "moved-sticker");
});

test("keeps a dragged sticker under the pointer on a zoomed page", async ({ page }) => {
  const { title } = await taskOnANote(page);
  const sticker = stickerOf(page, title);
  const box = await boxOf(sticker);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down("Control");
  for (let step = 0; step < 4; step++) await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await boxOf(sticker)).width).toBeGreaterThan(box.width * 1.5);

  const zoomed = await drag(page, sticker, { x: 50, y: 0 });

  await expect.poll(async () => (await boxOf(sticker)).x - zoomed.x).toBeCloseTo(50, 0);
});

test("opens a sticker's task by tapping it, as its document", async ({ page }, testInfo) => {
  const { title } = await taskOnANote(page);

  await stickerOf(page, title).click();

  await expect(itemLayer(page, title)).toBeVisible();
  await expect(itemLayer(page, title).getByRole("textbox", { name: "Task" })).toBeVisible();
  await saveScreenshot(page, testInfo, "open-task");
  await closeItem(page, title);
  await expect(stickerOf(page, title)).toBeVisible();
});
