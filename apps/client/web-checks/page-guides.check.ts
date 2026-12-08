import { expect, test } from "@playwright/test";
import {
  addNotePage,
  chooseGuides,
  expectGuides,
  newNote,
  notePage,
  openNotebookOf,
  openSpaceOfItsOwnAsNotebookMember,
} from "./notes";
import { saveScreenshot } from "./screenshot";
import { saved, upToDate } from "./sync-status";
import { bundleBuildTimeout } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

test("chooses a note page's guides, which stay after a reload, and a page added after it starts with them", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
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
});
