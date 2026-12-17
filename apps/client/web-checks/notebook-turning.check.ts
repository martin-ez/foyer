import { expect, type Locator, type Page, test } from "@playwright/test";
import { still } from "./fingers";
import { fingerOn, middleOf, stopTheClock, tapOnStoppedClock } from "./moving";
import {
  addNotePage,
  expectOnFreshPage,
  freshPage,
  newNote,
  notebookLayer,
  notePage,
  openNotebookOf,
  putNotebookBack,
} from "./notes";
import { saveScreenshot } from "./screenshot";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  openDetails,
  openFromList,
  openSpaceOfItsOwn,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

function arrow(page: Page, way: "Previous" | "Next"): Locator {
  return page.getByRole("button", { name: `${way} page`, exact: true }).first();
}

function saysPage(page: Page, at: number, of: number): Locator {
  return page.getByText(new RegExp(`^Page ${at} of ${of}( · swipe to turn)?$`));
}

async function swipe(
  page: Page,
  sheet: Locator,
  shareOfWidth: number,
  { flick = false, meanwhile }: { flick?: boolean; meanwhile?: () => Promise<void> } = {},
) {
  const box = await shownOf(page, sheet);
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const touch = await page.context().newCDPSession(page);
  const start = Date.now();
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x: number | null, afterMs: number) =>
    touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x === null ? [] : [{ x, y: from.y, id: 1 }],
      timestamp: (start + afterMs) / 1000,
    });
  const steps = flick ? 3 : 12;
  const stepMs = 16;
  await send("touchStart", from.x, 0);
  for (let step = 1; step <= steps; step++) {
    await send("touchMove", from.x + (box.width * shareOfWidth * step) / steps, step * stepMs);
  }
  await meanwhile?.();
  await send("touchEnd", null, steps * stepMs + (flick ? stepMs / 2 : 200));
  await touch.detach();
}

test("turns a notebook's pages with its arrows, through each note's pages to a fresh page at the end, then the back cover", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  await expect(saysPage(page, 1, 1)).toBeVisible();
  await expect(arrow(page, "Previous")).toBeDisabled();
  await expect(arrow(page, "Next")).toBeDisabled();

  const title = `Garden plans ${Date.now()}`;
  await newNote(page, title, "East bed");
  await expect(saysPage(page, 1, 2)).toBeVisible();
  await addNotePage(page);
  await expect(notePage(page, title, 2)).toBeVisible();
  await expect(saysPage(page, 2, 3)).toBeVisible();

  await arrow(page, "Next").click();
  await expectOnFreshPage(page);
  await expect(saysPage(page, 3, 3)).toBeVisible();
  await expect(arrow(page, "Next")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Turn to the next page" })).toHaveCount(0);
  await saveScreenshot(page, testInfo, "notebook-turning-end");

  await arrow(page, "Previous").click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await arrow(page, "Previous").click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(saysPage(page, 1, 3)).toBeVisible();
  await expect(arrow(page, "Previous")).toBeDisabled();
});

test("turns the pages of a notebook opened in front of a view with the arrows in its bar, which says where its page is", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const first = `Garden plans ${Date.now()}`;
  await newNote(page, first, "East bed");
  await putNotebookBack(page);
  const second = await addTask(page, `Seed swap ${Date.now()}`);
  await openFromList(page, second);
  await openDetails(page, second);
  await page.getByRole("button", { name: "Turn into a note" }).click();
  await page.getByRole("button", { name: "Turn it into a note" }).click();

  const layer = notebookLayer(page, space);
  const bar = layer.getByRole("toolbar", { name: "The notebook", exact: true });
  const layerArrow = (way: "Previous" | "Next") =>
    bar.getByRole("button", { name: `${way} page`, exact: true });
  const says = (at: number) => bar.getByText(`Page ${at} of 3`, { exact: true });
  await expect(layer.getByLabel(`${second}, page 1`, { exact: true })).toBeVisible();
  await expect(says(2)).toBeVisible();
  await saveScreenshot(page, testInfo, "notebook-layer-arrows");

  await layerArrow("Previous").click();
  await expect(layer.getByLabel(`${first}, page 1`, { exact: true })).toBeVisible();
  await expect(says(1)).toBeVisible();
  await expect(layerArrow("Previous")).toBeDisabled();

  await layerArrow("Next").click();
  await expect(says(2)).toBeVisible();
  await layerArrow("Next").click();
  await expect(layer.getByLabel(/^Note, .+, page 1$/)).toBeVisible();
  await expect(says(3)).toBeVisible();
  await expect(layerArrow("Next")).toBeDisabled();
});

test("on a phone, turns a notebook's page with a swipe that it follows, and lets it fall back when let go early", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only phones turn pages with a swipe.");
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const title = `Seed swap ${Date.now()}`;
  await newNote(page, title, "Saturday");
  await expect(saysPage(page, 1, 2)).toBeVisible();
  await expect(page.getByText("Page 1 of 2 · swipe to turn", { exact: true })).toBeVisible();

  await swipe(page, notePage(page, title, 1), -0.35, {
    meanwhile: () => saveScreenshot(page, testInfo, "notebook-turning-swipe"),
  });
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(saysPage(page, 1, 2)).toBeVisible();

  await swipe(page, notePage(page, title, 1), -0.7);
  await expect(freshPage(page)).toBeVisible();
  await expect(saysPage(page, 2, 2)).toBeVisible();

  await swipe(page, freshPage(page), -0.7, {
    meanwhile: () => saveScreenshot(page, testInfo, "notebook-turning-back-cover"),
  });
  await expect(saysPage(page, 2, 2)).toBeVisible();

  await swipe(page, freshPage(page), 0.4, {
    meanwhile: () => saveScreenshot(page, testInfo, "notebook-turning-back"),
  });
  await expect(saysPage(page, 2, 2)).toBeVisible();

  await swipe(page, freshPage(page), 0.2, { flick: true });
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(saysPage(page, 1, 2)).toBeVisible();

  await swipe(page, notePage(page, title, 1), -0.2, { flick: true });
  await expectOnFreshPage(page);
});

test("on a phone, stops a turning page under a finger that touches it, to push it back or carry it on", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only phones turn pages with a swipe.");
  await page.clock.install();
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const title = `Seed swap ${Date.now()}`;
  await newNote(page, title, "Saturday");
  await expect(saysPage(page, 1, 2)).toBeVisible();
  const at = middleOf(await boxOf(notePage(page, title, 1)));
  const written = page.getByText(title, { exact: true });
  const lying = await boxOf(written);
  const finger = await fingerOn(page);

  await stopTheClock(page);
  await tapOnStoppedClock(page, finger, middleOf(await boxOf(arrow(page, "Next"))));
  await page.clock.runFor(60);
  await finger.down(at);
  const caught = await boxOf(written);
  expect(caught).not.toEqual(lying);
  await page.clock.runFor(500);
  expect(await boxOf(written)).toEqual(caught);

  await page.clock.resume();
  for (let step = 1; step <= 6; step++) await finger.move({ x: at.x + step * 30, y: at.y }, 30);
  await finger.up(300);
  await expect(saysPage(page, 1, 2)).toBeVisible();
  await expect.poll(() => boxOf(written)).toEqual(lying);

  await stopTheClock(page);
  await tapOnStoppedClock(page, finger, middleOf(await boxOf(arrow(page, "Next"))));
  await page.clock.runFor(60);
  await finger.down(at);
  await page.clock.resume();
  for (let step = 1; step <= 6; step++) await finger.move({ x: at.x - step * 30, y: at.y }, 30);
  await finger.up(300);
  await expect(freshPage(page)).toBeVisible();
  await expect(saysPage(page, 2, 2)).toBeVisible();
});

test("doesn't turn a notebook's page with a swipe on an iPad, and moves it instead once a phone zooms in on it, until its edge shows and a new swipe turns it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const title = `Bike repairs ${Date.now()}`;
  await newNote(page, title, "Chain");
  await expect(saysPage(page, 1, 2)).toBeVisible();
  const sheet = notePage(page, title, 1);
  const written = page.getByRole("button", { name: "Chain", exact: true });
  const onFirstPage = page.getByText("Page 1 of 2", { exact: true });

  if (testInfo.project.name === "phone") await pinchOut(page, sheet);
  await expect(onFirstPage).toBeVisible();
  const before = await boxOf(written);
  await swipe(page, sheet, -0.7);
  await expect(sheet).toBeVisible();
  await expect(onFirstPage).toBeVisible();
  if (testInfo.project.name !== "phone") return;
  await expect.poll(async () => (await boxOf(written)).x).toBeLessThan(before.x - 20);
  const swiped = 0.7 * (await shownOf(page, sheet)).width;
  const across = async () => (await boxOf(written)).x;
  for (let swipes = 0; swipes < 10; swipes++) {
    const from = await still(across);
    await swipe(page, sheet, -0.7);
    await expect(onFirstPage).toBeVisible();
    if (from - (await still(across)) < swiped - 5) break;
  }
  await swipe(page, sheet, -0.7);
  await expect(saysPage(page, 2, 2).first()).toBeVisible();
});

async function shownOf(page: Page, sheet: Locator) {
  const box = await boxOf(sheet);
  const screen = page.viewportSize() ?? { width: box.x + box.width, height: box.y + box.height };
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const width = Math.min(screen.width, box.x + box.width) - x;
  const height = Math.min(screen.height, box.y + box.height) - y;
  return { x, y, width, height };
}

async function pinchOut(page: Page, sheet: Locator) {
  const box = await boxOf(sheet);
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const touch = await page.context().newCDPSession(page);
  const fingers = (apart: number) => [
    { x: middle.x - apart, y: middle.y, id: 1 },
    { x: middle.x + apart, y: middle.y, id: 2 },
  ];
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: fingers(20),
  });
  for (let apart = 30; apart <= 120; apart += 10) {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: fingers(apart),
    });
  }
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await touch.detach();
}
