import { expect, test } from "@playwright/test";
import {
  addNotePage,
  chooseGuides,
  expectGuides,
  freshPage,
  leaveCorner,
  newNote,
  notePage,
  openNotebookOf,
  paperButton,
  paperButtonShows,
  papers,
} from "./notes";
import { saveScreenshot } from "./screenshot";
import { saved, upToDate } from "./sync-status";
import { boxOf, bundleBuildTimeout, lyingStill, openSpaceOfItsOwn } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

test("chooses a note page's guides, which stay after a reload, and a page added after it starts with them, and shows the paper button for a while on a page turned to, or while the pointer is near", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const title = `Garden plans ${Date.now()}`;
  await newNote(page, title, "East bed");
  await expectGuides(page, "Blank");

  for (const name of ["Dotted", "Lined", "Grid"]) {
    await chooseGuides(page, name);
    await expectGuides(page, name);
    await saved(page);
    await saveScreenshot(page, testInfo, `page-guides-${name.toLowerCase()}`);
  }

  await page.reload();
  await upToDate(page);
  await openNotebookOf(page, space);
  await expect(notePage(page, title, 1)).toBeVisible();
  await expectGuides(page, "Grid");

  await addNotePage(page);
  await expect(notePage(page, title, 2)).toBeVisible();
  await expectGuides(page, "Grid");
  await saved(page);

  await page.reload();
  await upToDate(page);
  await openNotebookOf(page, space);
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await expectGuides(page, "Grid");

  await leaveCorner(page);
  const shows = () => expect.poll(() => paperButtonShows(page));
  await shows().toBe(0);
  await page.getByRole("button", { name: "Previous page", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(notePage(page, title, 1)).toBeVisible();
  await shows().toBe(1);
  await shows().toBe(0);

  await lyingStill(paperButton(page));
  const button = await boxOf(paperButton(page));
  await page.mouse.move(button.x - button.width / 2, button.y + button.height / 2, { steps: 4 });
  await shows().toBe(1);
  await page.getByRole("button", { name: "Next page", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(notePage(page, title, 2)).toBeVisible();
  const pastTheWhileATouchShowsIt = 2_500;
  await page.waitForTimeout(pastTheWhileATouchShowsIt);
  expect(await paperButtonShows(page)).toBe(1);
});

test("shows a page's paper button only near its top corner: while a pointer is near, and on a touch screen for a while after a finger taps near the corner", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await page.mouse.move(1, (page.viewportSize()?.height ?? 2) - 1);
  const shows = () => expect.poll(() => paperButtonShows(page));
  await shows().toBe(0);

  const button = await boxOf(paperButton(page));
  const sheet = await boxOf(freshPage(page));
  expect(button.x + button.width).toBeLessThan(sheet.x + sheet.width);
  expect(button.x + button.width).toBeGreaterThan(sheet.x + sheet.width - 60);
  expect(button.y).toBeGreaterThan(sheet.y);
  expect(button.y).toBeLessThan(sheet.y + 60);
  await page.mouse.move(button.x - button.width / 2, button.y + button.height / 2, { steps: 4 });
  await shows().toBe(1);
  await expect(papers(page)).toHaveCount(0);
  await saveScreenshot(page, testInfo, "paper-corner-near");
  await page.mouse.move(sheet.x + sheet.width / 2, sheet.y + sheet.height / 2, { steps: 4 });
  await shows().toBe(0);

  await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
  await shows().toBe(1);
  await expect(papers(page)).toHaveCount(0);
  await shows().toBe(0);

  await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
  await shows().toBe(1);
  await paperButton(page).tap();
  await expect(papers(page)).toBeVisible();
  await expect(
    papers(page).getByRole("radio", { name: "Blank paper", exact: true, checked: true }),
  ).toBeVisible();
  await saveScreenshot(page, testInfo, "paper-corner-papers-out");
  await papers(page).getByRole("radio", { name: "Dotted paper", exact: true }).tap();
  await expect(
    papers(page).getByRole("radio", { name: "Dotted paper", exact: true, checked: true }),
  ).toBeVisible();
  await page.touchscreen.tap(sheet.x + sheet.width / 3, sheet.y + sheet.height * 0.8);
  await expect(papers(page)).toHaveCount(0);
  await shows().toBe(0);
  await expectGuides(page, "Dotted");

  await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2, { steps: 4 });
  await expect(papers(page)).toBeVisible();
  await leaveCorner(page);
  await shows().toBe(0);

  await paperButton(page).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(paperButton(page)).toBeFocused();
  await shows().toBe(1);
  await page.keyboard.press("Enter");
  const dotted = papers(page).getByRole("radio", { name: "Dotted paper", exact: true });
  await expect(dotted).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(
    papers(page).getByRole("radio", { name: "Grid paper", exact: true, checked: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(papers(page)).toHaveCount(0);
  await shows().toBe(0);
  await expectGuides(page, "Grid");
});
