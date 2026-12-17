import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  closeItem,
  drag,
  itemLayer,
  itemPage,
  lyingStill,
  openFromList,
  openSpaceOfItsOwn,
  openTaskDetails,
  sameMemberOnAnotherDevice,
  stickerOf,
  taskRow,
} from "./tasks";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  space = await openSpaceOfItsOwn(page);
});

async function taskOnABodyPage(page: Page): Promise<{ parent: string; title: string }> {
  const parent = await addTask(page, `Party ${Date.now()}`);
  await openTaskDetails(page, parent);
  const title = `Cake ${Date.now()}`;
  await page.getByLabel("New task under it").fill(title);
  await page.getByRole("button", { name: "Add under it" }).click();
  await saved(page);
  await closeItem(page, parent);
  await openFromList(page, parent);
  await expect(stickerOf(page, title)).toBeVisible();
  await lyingStill(itemLayer(page, parent));
  return { parent, title };
}

test("moves a sticker by dragging it, on this device and another", async ({ page }, testInfo) => {
  const { parent, title } = await taskOnABodyPage(page);
  const other = await sameMemberOnAnotherDevice(page, space);
  await openFromList(other, parent);
  await lyingStill(itemLayer(other, parent));
  const before = await boxOf(stickerOf(other, title));

  await drag(page, stickerOf(page, title), { x: 60, y: 0 });

  await expectOnAnotherDevice
    .poll(async () => (await boxOf(stickerOf(other, title))).x)
    .toBeGreaterThan(before.x);
  await saved(page);
  await saveScreenshot(page, testInfo, "moved-sticker");
});

test("keeps a dragged sticker under the pointer on a zoomed page", async ({ page }) => {
  const { title } = await taskOnABodyPage(page);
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

test("opens a sticker's task by tapping it, on its own page", async ({ page }, testInfo) => {
  const { parent, title } = await taskOnABodyPage(page);

  await stickerOf(page, title).click();

  await expect(itemLayer(page, title)).toBeVisible();
  await expect(itemPage(page, title)).toBeVisible();
  await saveScreenshot(page, testInfo, "open-task");
  await closeItem(page, title);
  await closeItem(page, parent);
  await expect(taskRow(page, title)).toBeVisible();
});
