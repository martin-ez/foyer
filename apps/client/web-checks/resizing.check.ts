import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { dayPage, paperPile, restingBoxOf } from "./calendar-pages";
import { openCard } from "./moving";
import {
  addNotePage,
  freshPage,
  newNote,
  notebookInCorner,
  notebookOnItsOwn,
  notePage,
  openNotebookOf,
} from "./notes";
import { describeDayInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { bundleBuildTimeout, openApp, openSpaceOfItsOwn } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

const phoneWide = { width: 600, height: 834 };

async function resizeTo(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.waitForTimeout(600);
}

test(
  "lays a space's notebook open at a note over its list when the window narrows, and back beside the list on the same page when it widens",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwn(page);
    await openNotebookOf(page, space);
    const title = `Resized ${Date.now()}`;
    await newNote(page, title);
    await addNotePage(page);
    await expect(notePage(page, title, 2)).toBeVisible();
    await page.getByRole("button", { name: "Bring the list back beside the notebook" }).click();
    const notebookBar = page.getByRole("toolbar", { name: "The notebook", exact: true });
    await expect(notebookBar).toBeVisible();
    const wide = page.viewportSize() ?? { width: 1194, height: 834 };

    await resizeTo(page, phoneWide);
    await expect(notePage(page, title, 2)).toBeVisible();
    await expect(notebookOnItsOwn(page)).toBeVisible();
    await expect(notebookInCorner(page)).toBeHidden();
    await saveScreenshot(page, testInfo, "resizing-notebook-narrowed");

    await resizeTo(page, wide);
    await expect(notePage(page, title, 2)).toBeVisible();
    await expect(notebookBar).toBeVisible();
    await expect(notebookOnItsOwn(page)).toBeHidden();
  },
);

test("puts a space's notebook on its fresh page into the corner when the window narrows, and lays it beside the list again when it widens", {
  tag: oneViewport,
}, async ({ page }) => {
  await openSpaceOfItsOwn(page);
  await expect(freshPage(page)).toBeVisible();
  const wide = page.viewportSize() ?? { width: 1194, height: 834 };

  await resizeTo(page, phoneWide);
  await expect(notebookInCorner(page)).toBeVisible();
  await expect(notebookOnItsOwn(page)).toBeHidden();

  await resizeTo(page, wide);
  await expect(freshPage(page)).toBeVisible();
  await expect(notebookInCorner(page)).toBeHidden();
});

test("lays a space's notebook that had the whole width over its list when the window narrows, though on its fresh page, and gives it the whole width again when it widens", {
  tag: oneViewport,
}, async ({ page }) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await restingBoxOf(page, freshPage(page));
  const wide = page.viewportSize() ?? { width: 1194, height: 834 };

  await resizeTo(page, phoneWide);
  await expect(notebookOnItsOwn(page)).toBeVisible();
  await expect(freshPage(page)).toBeVisible();
  await expect(notebookInCorner(page)).toBeHidden();

  await resizeTo(page, wide);
  await expect(notebookOnItsOwn(page)).toBeVisible();
  await expect(freshPage(page)).toBeVisible();
});

test("keeps the Calendar's week laid over the list when the window narrows, and shows it again when it widens", {
  tag: oneViewport,
}, async ({ page }) => {
  await openApp(page);
  await openCard(page, "Calendar");
  const week = page.getByRole("radio", { name: "Week" });
  await week.click();
  await expect(week).toBeChecked();
  const wide = page.viewportSize() ?? { width: 1194, height: 834 };

  await resizeTo(page, phoneWide);
  await expect(paperPile(page)).toHaveAttribute("aria-label", "Day page and month");
  await resizeTo(page, wide);
  await expect(week).toBeChecked();
});

test("puts the Calendar's day page into the pile when the window narrows, unless it had the whole width, when it lies over the list", {
  tag: oneViewport,
}, async ({ page }) => {
  await openApp(page);
  await openCard(page, "Calendar");
  const dayBar = page.getByRole("toolbar", { name: "The day's page", exact: true });
  await expect(dayBar).toBeVisible();
  const wide = page.viewportSize() ?? { width: 1194, height: 834 };

  await resizeTo(page, phoneWide);
  await expect(paperPile(page)).toHaveAttribute("aria-label", "Day page, week and month");
  await resizeTo(page, wide);
  await expect(dayBar).toBeVisible();

  await dayBar.getByRole("button", { name: "Give the page the whole width" }).click();
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the day's page" });
  await expect(bringBack).toBeVisible();
  await restingBoxOf(page, dayPage(page, await describeDayInBrowser(page, 0)));
  await resizeTo(page, phoneWide);
  await expect(paperPile(page)).toHaveAttribute("aria-label", "Week and month");
  await resizeTo(page, wide);
  await expect(bringBack).toBeVisible();
});
