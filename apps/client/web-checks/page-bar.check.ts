import { expect, type Page, test } from "@playwright/test";
import { openCard } from "./moving";
import { newNote, notePage, openNotebookOf, openSpaceOfItsOwnAsNotebookMember } from "./notes";
import { dayTitleInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import { bundleBuildTimeout, openApp } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

function bar(page: Page, name: "The day's page" | "The notebook") {
  return page.getByRole("toolbar", { name, exact: true });
}

test("lays a day's page beside the Calendar's list under its bar, gives it the whole width, turns to the next day and brings the list back", async ({
  page,
}, testInfo) => {
  await openApp(page);
  await openCard(page, "Calendar");
  const title = page.getByRole("heading");
  const list = page.getByText("Upcoming events", { exact: true });
  await expect(title).toHaveText(await dayTitleInBrowser(page, 0));

  if (testInfo.project.name === "phone") {
    await expect(list).toBeVisible();
    await expect(bar(page, "The day's page")).toHaveCount(0);
    return;
  }

  const dayBar = bar(page, "The day's page");
  await expect(dayBar).toBeVisible();
  await expect(dayBar.getByText("Page", { exact: true })).toBeVisible();
  await expect(dayBar.getByRole("button")).toHaveCount(1);
  await expect(list).toBeVisible();
  const listBox = await list.boundingBox();
  const barBox = await dayBar.boundingBox();
  expect(listBox && barBox && listBox.x + listBox.width < barBox.x).toBe(true);
  await saveScreenshot(page, testInfo, "page-bar-day");

  await dayBar.getByRole("button", { name: "Give the page the whole width" }).click();
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the day's page" });
  await expect(bringBack).toBeVisible();
  await expect(list).toBeHidden();
  await expect(dayBar).toHaveCount(0);
  await saveScreenshot(page, testInfo, "page-bar-day-whole-width");

  await page.getByRole("button", { name: "Turn to the next day" }).click();
  await expect(title).toHaveText(await dayTitleInBrowser(page, 1));
  await expect(bringBack).toBeVisible();

  await bringBack.click();
  await expect(list).toBeVisible();
  await expect(dayBar).toBeVisible();
  await expect(bringBack).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Turn to the next day" })).toHaveCount(0);
});

test("lays a notebook's page beside its list under a bar that says where it is and turns it, and gives it the whole width", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
  await openNotebookOf(page, space);
  const title = `Bar ${Date.now()}`;
  await newNote(page, title);
  await page.getByRole("button", { name: "Add a page" }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await saved(page);

  if (testInfo.project.name === "phone") {
    await expect(bar(page, "The notebook")).toHaveCount(0);
    await page.getByRole("button", { name: "Previous page" }).click();
    await expect(notePage(page, title, 1)).toBeVisible();
    return;
  }

  const notebookBar = bar(page, "The notebook");
  await expect(notebookBar.getByText("Page 2 of 2", { exact: true })).toBeVisible();
  await notebookBar.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(notebookBar.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "page-bar-notebook");

  await notebookBar.getByRole("button", { name: "Give the notebook the whole width" }).click();
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the notebook" });
  await expect(bringBack).toBeVisible();
  await expect(notebookBar).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New note" })).toBeHidden();
  await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "page-bar-notebook-whole-width");

  const turn = page.getByRole("button", { name: "Turn to the next page" });
  await turn.click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await expect(page.getByText("Page 2 of 2", { exact: true })).toBeVisible();
  await expect(turn).toHaveCount(0);

  await bringBack.click();
  await expect(page.getByRole("button", { name: "New note" })).toBeVisible();
  await expect(notebookBar.getByText("Page 2 of 2", { exact: true })).toBeVisible();
});
