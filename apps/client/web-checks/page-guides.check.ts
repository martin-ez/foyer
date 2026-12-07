import { expect, type Page, test } from "@playwright/test";
import { newNote, notePage, openNotebookOf, openSpaceOfItsOwnAsNotebookMember } from "./notes";
import { saveScreenshot } from "./screenshot";
import { saved, upToDate } from "./sync-status";
import { bundleBuildTimeout } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

function guides(page: Page, name: string, checked?: boolean) {
  return page
    .getByRole("radiogroup", { name: "Guides" })
    .getByRole("radio", { name, exact: true, ...(checked === undefined ? {} : { checked }) });
}

test("chooses a note page's guides, which stay after a reload, and a page added after it starts with them", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
  await openNotebookOf(page, space);
  const title = `Garden plans ${Date.now()}`;
  await newNote(page, space, title, "East bed");
  await expect(guides(page, "Blank", true)).toBeVisible();

  for (const name of ["Dotted", "Lined", "Grid"]) {
    await guides(page, name).click();
    await expect(guides(page, name, true)).toBeVisible();
    await saved(page);
    await saveScreenshot(page, testInfo, `page-guides-${name.toLowerCase()}`);
  }

  await page.reload();
  await upToDate(page);
  await openNotebookOf(page, space);
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(guides(page, "Grid", true)).toBeVisible();

  await page.getByRole("button", { name: "Add a page" }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await expect(guides(page, "Grid", true)).toBeVisible();
  await saved(page);

  await page.reload();
  await upToDate(page);
  await openNotebookOf(page, space);
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await expect(guides(page, "Grid", true)).toBeVisible();
});
