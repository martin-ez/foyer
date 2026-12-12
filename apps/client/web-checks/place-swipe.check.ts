import { expect, type Page, test } from "@playwright/test";
import { fingerOn, onPhone, openCard, titleHandle } from "./moving";
import { notebookInCorner, notebookOnItsOwn } from "./notes";
import { saveScreenshot } from "./screenshot";
import { boxOf, bundleBuildTimeout, openApp, viewTitle } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

/** Swipes a finger along the title row of the view in front by `share` of the row's width,
 *  leftward for a negative share, and lifts it unless `holding`. */
async function swipeTitleRow(page: Page, share: number, { holding = false } = {}) {
  const finger = await fingerOn(page);
  const title = await boxOf(titleHandle(page));
  const { width = 0 } = page.viewportSize() ?? {};
  const row = onPhone(page) ? width : width / 2;
  const from = { x: share < 0 ? row * 0.8 : row * 0.2, y: title.y + title.height / 2 };
  await finger.down(from);
  for (let step = 1; step <= 12; step++) {
    await finger.move({ x: from.x + (row * share * step) / 12, y: from.y }, 30);
    await page.waitForTimeout(30);
  }
  if (!holding) await finger.up(200);
  return finger;
}

test("swipes the title row to the place beside past a third of the row, and the old printing comes back before", async ({
  page,
}, testInfo) => {
  await openApp(page);
  await openCard(page, "Calendar");
  await expect(viewTitle(page)).toHaveText("Today");

  await swipeTitleRow(page, -0.15);
  await page.waitForTimeout(600);
  await expect(page).toHaveURL(/\/calendar/);
  await expect(viewTitle(page)).toHaveText("Today");

  await swipeTitleRow(page, 0.45);
  await page.waitForTimeout(600);
  await expect(page).toHaveURL(/\/calendar/);

  const finger = await swipeTitleRow(page, -0.45, { holding: true });
  await page.waitForTimeout(300);
  await saveScreenshot(page, testInfo, "place-swipe-past-a-third");
  await finger.up(200);
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(viewTitle(page)).toHaveText("Inbox");
  await expect(page.getByText("Only you · what has no space yet")).toBeVisible();
  await saveScreenshot(page, testInfo, "place-swipe-printed");

  await swipeTitleRow(page, 0.45);
  await expect(page).toHaveURL(/\/calendar/);
  await expect(viewTitle(page)).toHaveText("Today");
});

test("on a phone, lays the next place's paper over its list as the paper over the list it left travels off", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "On a wide screen, the page lies beside the list.");
  await openApp(page);
  await openCard(page, "Inbox");
  await notebookInCorner(page).click();
  await expect(notebookOnItsOwn(page)).toBeVisible();

  await swipeTitleRow(page, 0.45);
  await expect(page).toHaveURL(/\/calendar\?paper=day/);
  await expect(viewTitle(page)).toHaveText("Today");
  await saveScreenshot(page, testInfo, "place-swipe-with-a-paper");
});
