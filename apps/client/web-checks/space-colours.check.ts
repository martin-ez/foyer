import { expect, type Page, test } from "@playwright/test";
import { saveScreenshot } from "./screenshot";
import {
  addTask,
  bundleBuildTimeout,
  createSpaceOfItsOwn,
  openApp,
  openSpaceOfItsOwn,
  stickerOf,
  todayInBrowser,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

async function showSpaces(page: Page) {
  await page.getByRole("tab", { name: "Tasks" }).click();
  await page.getByRole("button", { name: "Spaces", exact: true }).click();
}

function coloursOf(page: Page, space: string) {
  return page.getByRole("radiogroup", { name: `${space}'s colour` });
}

test("gives a new space a colour, and changes it on each of the member's devices", async ({
  page,
}, testInfo) => {
  await openApp(page);
  const space = await createSpaceOfItsOwn(page);
  await showSpaces(page);
  await page.getByRole("button", { name: `Change ${space}'s colour` }).click();
  await expect(coloursOf(page, space).getByRole("radio", { checked: true })).toHaveCount(1);
  await coloursOf(page, space).scrollIntoViewIfNeeded();
  await saveScreenshot(page, testInfo, "space-colours");

  await coloursOf(page, space).getByRole("radio", { name: "Plum" }).click();

  await expect(coloursOf(page, space)).toBeHidden();
  await expect(page.getByText(/not saved yet/)).toBeHidden();
  const other = await page.context().newPage();
  await openApp(other);
  for (const device of [page, other]) {
    if (device === page) await device.reload();
    await expect(device.getByText("Up to date")).toBeVisible({ timeout: bundleBuildTimeout });
    await showSpaces(device);
    await device.getByRole("button", { name: `Change ${space}'s colour` }).click();
    await expect(coloursOf(device, space).getByRole("radio", { name: "Plum" })).toBeChecked();
  }
});

test("names each task's space in Today, beside its colour", async ({ page }, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  const title = await addTask(page);
  await stickerOf(page, title).click();
  await page.getByLabel("Date").fill(await todayInBrowser(page));
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "All lists" }).click();

  const today = page.getByRole("list", { name: "Today" });
  await expect(today.getByRole("button", { name: title })).toBeVisible();
  await expect(today.getByText(space, { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "today-spaces");
});
