import { expect, type Page, test } from "@playwright/test";
import { holdToLift } from "../src/design/tokens";
import { expectOnAnotherDevice } from "./another-device";
import { moveFingersApart } from "./fingers";
import { fingerOn, middleOf, onPhone } from "./moving";
import {
  dropOffThePage,
  freshPage,
  message,
  newNote,
  notePage,
  noteWithTask,
  openNotebookOf,
  stickOnNotebookPage,
  toTheFoot,
  typeOn,
} from "./notes";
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
  openSpace,
  openSpaceOfItsOwn,
  openTaskDetails,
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

test("takes a sticker off a note's page let go on the desk, and puts it back with Undo, on this device and another", async ({
  page,
}, testInfo) => {
  const { note, title } = await taskOnANote(page);
  const sticker = stickerOf(page, title);
  const stuck = await boxOf(sticker);
  const other = await sameMemberOnAnotherDevice(page, space);
  await openNotebookOf(other, space);
  await expect(notePage(other, note, 1)).toBeVisible();
  await expect(stickerOf(other, title)).toBeVisible();

  await dropOffThePage(page, notePage(page, note, 1), sticker);

  await expect(sticker).toBeHidden();
  await expect(message(page, `${title} is off this page`)).toBeVisible();
  await saveScreenshot(page, testInfo, "sticker-taken-off");
  await saved(page);
  await expectOnAnotherDevice(stickerOf(other, title)).toBeHidden();

  await page.getByRole("button", { name: "Undo", exact: true }).click();

  await expect(sticker).toBeVisible();
  await lyingStill(sticker);
  expect(await boxOf(sticker)).toEqual(stuck);
  await saved(page);
  await expectOnAnotherDevice(stickerOf(other, title)).toBeVisible();
});

test("takes a sticker off a note's page that a finger holds and carries to the screen's edge", async ({
  page,
}, testInfo) => {
  const { note, title } = await taskOnANote(page);
  const sticker = stickerOf(page, title);
  const from = middleOf(await boxOf(sticker));
  const finger = await fingerOn(page);
  await finger.down(from);
  await page.waitForTimeout(holdToLift + 200);
  const steps = 10;
  for (let step = 1; step <= steps; step++) {
    await finger.move({ x: from.x - ((from.x - 1) * step) / steps, y: from.y });
  }
  await page.waitForTimeout(200);
  await saveScreenshot(page, testInfo, "sticker-off-the-page");

  await finger.up(200);

  await expect(sticker).toBeHidden();
  await expect(message(page, `${title} is off this page`)).toBeVisible();
  await expect(notePage(page, note, 1)).toBeVisible();
  await expect(freshPage(page)).toBeHidden();
  await saved(page);
});

test("springs a task's sticker back to its place on the first page of the note it's under, let go off the page", async ({
  page,
}, testInfo) => {
  const title = await addTask(page, `Cake ${Date.now()}`);
  await openNotebookOf(page, space);
  const note = `Party ${Date.now()}`;
  await newNote(page, note);
  await openSpace(page, space);
  await openTaskDetails(page, title);
  await page.getByLabel("Put it under another item").fill(note);
  await page.getByRole("button", { name: `Put under “${note}”` }).click();
  await closeItem(page, title);
  await saved(page);
  await openNotebookOf(page, space);
  await expect(notePage(page, note, 1)).toBeVisible();
  const sticker = stickerOf(page, title);
  await lyingStill(sticker);
  const stuck = await boxOf(sticker);

  await dropOffThePage(page, notePage(page, note, 1), sticker);

  await expect(message(page, `${title} is under this note`)).toBeVisible();
  await lyingStill(sticker);
  expect(await boxOf(sticker)).toEqual(stuck);
  await saveScreenshot(page, testInfo, "sticker-sprung-back");
  await saved(page);
});

test("opens a task on a note's page whose tick lies under another sticker, stepped aside or dragged over it, when its edge is tapped, rather than ticking it", async ({
  page,
}, testInfo) => {
  const tasks: string[] = [];
  for (const name of ["Balloons", "Candles", "Cake"])
    tasks.push(await addTask(page, `${name} ${Date.now()}`));
  const [first = "", second = "", top = ""] = tasks;
  await openNotebookOf(page, space);
  const note = `Party ${Date.now()}`;
  await newNote(page, note, async () => {
    await toTheFoot(page, freshPage(page));
    await typeOn(page, freshPage(page), "Guests", { x: 0.4, y: 0.92 });
  });
  await openSpace(page, space);
  for (const task of tasks) {
    await openTaskDetails(page, task);
    await page.getByLabel("Put it under another item").fill(note);
    await page.getByRole("button", { name: `Put under “${note}”` }).click();
    await closeItem(page, task);
  }
  await saved(page);
  await openNotebookOf(page, space);
  await expect(notePage(page, note, 1)).toBeVisible();
  const done = (title: string) => page.getByRole("checkbox", { name: `Done: ${title}` });
  await lyingStill(stickerOf(page, top));

  await expect(done(first)).toHaveCount(0);
  await expect(done(second)).toHaveCount(0);
  await expect(done(top)).toBeVisible();
  const edge = await boxOf(stickerOf(page, first));
  const covering = await boxOf(stickerOf(page, second));
  const atEdge = { x: (edge.x + covering.x) / 2, y: edge.y + edge.height / 2 };
  await saveScreenshot(page, testInfo, "tasks-stepped-aside");
  await page.mouse.click(atEdge.x, atEdge.y);

  await expect(itemLayer(page, first)).toBeVisible();
  const doneInLayer = itemLayer(page, first).getByRole("checkbox", { name: `Done: ${first}` });
  await expect(doneInLayer).not.toBeChecked();
  await closeItem(page, first);
  await done(top).click();
  await expect(done(top)).toBeChecked();
  await expect(stickerOf(page, first)).not.toHaveAccessibleName(/, done\b/);

  const onTop = await boxOf(stickerOf(page, top));
  await page.mouse.move(atEdge.x, atEdge.y);
  await page.mouse.down();
  await page.mouse.move(atEdge.x + onTop.x - edge.x, atEdge.y, { steps: 8 });
  await page.mouse.up();
  await lyingStill(stickerOf(page, first));

  await expect(done(top)).toHaveCount(0);
  await expect(done(first)).toBeVisible();
  await saved(page);
});

test("lands a sticker carried off a note's page and back onto its paper where it's let go", async ({
  page,
}) => {
  const { note, title } = await taskOnANote(page);
  const sticker = stickerOf(page, title);
  const sheet = notePage(page, note, 1);
  await lyingStill(sheet);
  const desk = await boxOf(sheet);
  const before = await boxOf(sticker);
  const from = middleOf(before);

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(desk.x + 4, from.y, { steps: 8 });
  await page.mouse.move(from.x, from.y + 80, { steps: 8 });
  await page.mouse.up();

  await expect(sticker).toBeVisible();
  await lyingStill(sticker);
  expect((await boxOf(sticker)).y).toBeGreaterThan(before.y + 40);
  await expect(message(page, `${title} is off this page`)).toHaveCount(0);
  await saved(page);
});

test("leaves a sticker taken off a note's page with Undo once another device has stuck it there again", async ({
  page,
}) => {
  const { note, title } = await taskOnANote(page);
  const other = await sameMemberOnAnotherDevice(page, space);
  await openNotebookOf(other, space);
  await expect(notePage(other, note, 1)).toBeVisible();
  await dropOffThePage(page, notePage(page, note, 1), stickerOf(page, title));
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await undo.hover();
  await saved(page);
  await expectOnAnotherDevice(stickerOf(other, title)).toBeHidden();

  await stickOnNotebookPage(other, notePage(other, note, 1), title);
  await saved(other);
  await expectOnAnotherDevice(stickerOf(page, title)).toBeVisible();
  await undo.click();

  await saved(page);
  await expect(stickerOf(page, title)).toHaveCount(1);
  await expectOnAnotherDevice(stickerOf(other, title)).toHaveCount(1);
});

test("zooms the page under two fingers that spread on a sticker", async ({ page }) => {
  const { title } = await taskOnANote(page);
  const sticker = stickerOf(page, title);
  const before = await boxOf(sticker);

  await moveFingersApart(page, sticker, 20, 80);

  await expect.poll(async () => (await boxOf(sticker)).width).toBeGreaterThan(before.width * 1.5);
  await expect(itemLayer(page, title)).toHaveCount(0);
});
