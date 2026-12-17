import { expect, type Page, test } from "@playwright/test";
import { holdToLift } from "../src/design/tokens";
import { expectOnAnotherDevice } from "./another-device";
import { moveFingersApart } from "./fingers";
import { fingerOn, middleOf, onPhone } from "./moving";
import { freshPage, notePage, noteWithTask, openNotebookOf } from "./notes";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  closeItem,
  drag,
  itemLayer,
  lyingStill,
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

test("opens a sticker's task with a finger's tap, and lifts the sticker to move only once the finger has held it", async ({
  page,
}, testInfo) => {
  const { note, title } = await taskOnANote(page);
  const sticker = stickerOf(page, title);
  const finger = await fingerOn(page);
  await finger.down(middleOf(await boxOf(sticker)));
  await finger.up(60);
  await expect(itemLayer(page, title)).toBeVisible();
  await closeItem(page, title);
  await lyingStill(sticker);
  await expect(page.getByRole("textbox", { name: "Text" })).toHaveCount(0);

  const stuck = await boxOf(sticker);
  await finger.down(middleOf(stuck));
  await page.waitForTimeout(holdToLift + 200);
  await finger.up();
  await lyingStill(sticker);
  expect(await boxOf(sticker)).toEqual(stuck);
  await expect(itemLayer(page, title)).toHaveCount(0);

  const other = await sameMemberOnAnotherDevice(page, space);
  await openNotebookOf(other, space);
  await expect(notePage(other, note, 1)).toBeVisible();
  const before = await boxOf(stickerOf(other, title));
  const from = middleOf(await boxOf(sticker));
  await finger.down(from);
  await page.waitForTimeout(holdToLift + 200);
  await saveScreenshot(page, testInfo, "held-sticker");
  for (let step = 1; step <= 8; step++) await finger.move({ x: from.x + step * 8, y: from.y });
  await finger.up(200);

  await expectOnAnotherDevice
    .poll(async () => (await boxOf(stickerOf(other, title))).x)
    .toBeGreaterThan(before.x);
  await saved(page);
});

test("moves the page, not a sticker, under a finger that moves as soon as it touches the sticker", async ({
  page,
}) => {
  const { note, title } = await taskOnANote(page);
  const sticker = stickerOf(page, title);
  const before = await boxOf(sticker);
  const from = middleOf(before);
  const finger = await fingerOn(page);
  await finger.down(from);
  for (let step = 1; step <= 12; step++) await finger.move({ x: from.x - step * 20, y: from.y });
  await finger.up(200);

  if (onPhone(page)) {
    await expect(freshPage(page)).toBeVisible();
    const back = middleOf(await boxOf(freshPage(page)));
    await finger.down(back);
    for (let step = 1; step <= 12; step++) await finger.move({ x: back.x + step * 20, y: back.y });
    await finger.up(200);
    await expect(notePage(page, note, 1)).toBeVisible();
  }
  await lyingStill(sticker);
  const after = await boxOf(sticker);
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  await expect(itemLayer(page, title)).toHaveCount(0);
});

test("zooms the page under two fingers that spread on a sticker", async ({ page }) => {
  const { title } = await taskOnANote(page);
  const sticker = stickerOf(page, title);
  const before = await boxOf(sticker);

  await moveFingersApart(page, sticker, 20, 80);

  await expect.poll(async () => (await boxOf(sticker)).width).toBeGreaterThan(before.width * 1.5);
  await expect(itemLayer(page, title)).toHaveCount(0);
});
