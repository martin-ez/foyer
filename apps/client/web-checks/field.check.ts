import { expect, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { showAllCards } from "./moving";
import { saveScreenshot } from "./screenshot";
import {
  addTask,
  bundleBuildTimeout,
  createSpaceOfItsOwn,
  openApp,
  openSpace,
  openSpaceOfItsOwn,
  openTaskDetails,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

test("says under a space's new name why it would be refused, until it's changed", async ({
  page,
}, testInfo) => {
  await openApp(page);
  const taken = await createSpaceOfItsOwn(page);
  const name = await createSpaceOfItsOwn(page);
  await openSpace(page, name);
  await page
    .getByRole("button", {
      name: "This space: rename, change its colour, show its done tasks or archive",
    })
    .click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const field = page.getByRole("textbox", { name: `New name for ${name}` });
  const save = page.getByRole("button", { name: "Save" });
  const refused = page.getByText(`Another space you see is called “${taken}”.`);

  await expect(field).toBeFocused();
  await field.fill(taken);
  await expect(refused).toBeVisible();
  await expect(save).toBeDisabled();
  await saveScreenshot(page, testInfo, "field-refused");

  await field.fill(`${taken} too`);
  await expect(refused).toBeHidden();
  await expect(save).toBeEnabled();
  await saveScreenshot(page, testInfo, "field-writing");
  await page.getByRole("button", { name: "Cancel" }).click();

  await showAllCards(page);
  await page.getByRole("button", { name: "New space" }).click();
  await expect(page.getByRole("textbox", { name: "Space name" })).toBeFocused();
  await saveScreenshot(page, testInfo, "field-new-space");
});

test(
  "says under a task's title why it won't save",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    await openSpaceOfItsOwn(page);
    const title = await addTask(page);
    await openTaskDetails(page, title);
    const blank = page.getByText("A title can't be blank.");
    const save = page.getByRole("button", { name: "Save" });

    await page.getByRole("textbox", { name: "Title", exact: true }).fill("");
    await expect(blank).toBeVisible();
    await expect(save).toBeDisabled();
    await saveScreenshot(page, testInfo, "field-task-refused");

    await page.getByRole("textbox", { name: "Title", exact: true }).fill(`${title} too`);
    await expect(blank).toBeHidden();
    await expect(save).toBeEnabled();
  },
);
