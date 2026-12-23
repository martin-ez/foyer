import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "../browser";
import { goTo, titleOf, untilNothingMoves } from "../documents/new-app";
import { saveScreenshot } from "../screenshot";
import { member, signIn } from "../sign-in";
import { notSavedYet, saved, upToDate } from "../sync-status";
import { bundleBuildTimeout, captureTask, openSpace, openSpaceOfItsOwn, taskRow } from "../tasks";
import { convert, takeStep } from "./steps";

const changesOverIn = 20_000;
const newAppsMenu = (page: Page) => page.getByRole("button", { name: "Open the menu" });

test.beforeEach(() => {
  test.setTimeout(2 * bundleBuildTimeout + 90_000);
});

test(
  "moves an open tab to the new app and back, and lists what it never sent",
  { tag: oneViewport },
  async ({ page, browser }, testInfo) => {
    const space = await openSpaceOfItsOwn(page);
    await captureTask(page, "Water the plants");
    await saved(page);

    await takeStep(page, "freeze");
    await expect(page.getByText(/^Foyer is moving to its new app/)).toBeVisible();
    await captureTask(page, "Buy milk");
    await notSavedYet(page);
    await saveScreenshot(page, testInfo, "switch-frozen");
    await convert(page);
    await takeStep(page, "switch");

    await expect(newAppsMenu(page)).toBeVisible({ timeout: bundleBuildTimeout });
    await expect(titleOf(page, space)).toBeVisible();
    await expect(page.getByRole("link", { name: "Water the plants" })).toBeVisible();
    await expect(page).not.toHaveURL(/\/new/);
    await goTo(page, "Today");
    await expect(page).toHaveURL("/today");
    const row = page.getByRole("link", { name: "1 change wasn’t sent before the switch" });
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "switch-today");
    await row.click();
    await expect(titleOf(page, "Not sent")).toBeVisible();
    await expect(page.getByRole("listitem")).toContainText(["Adding “Buy milk”"]);
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "switch-not-sent");
    await page.getByRole("button", { name: "Tick Adding “Buy milk”" }).click();
    await page.goBack();
    await expect(titleOf(page, "Today")).toBeVisible();
    await expect(row).toBeHidden();
    await page.reload();
    await expect(titleOf(page, "Today")).toBeVisible();
    await expect(row).toBeHidden();

    const another = await browser.newContext(testInfo.project.use);
    const opened = await another.newPage();
    await signIn(opened, member);
    await expect(newAppsMenu(opened)).toBeVisible({ timeout: bundleBuildTimeout });
    await another.close();

    await takeStep(page, "go-back");
    await upToDate(page, changesOverIn);
    await openSpace(page, space);
    await expect(taskRow(page, "Water the plants")).toBeVisible();
    await expect(taskRow(page, "Buy milk")).toBeHidden();
  },
);

test("sends what was changed while today's Foyer was frozen once it's unfrozen", {
  tag: oneViewport,
}, async ({ page }) => {
  await openSpaceOfItsOwn(page);
  await takeStep(page, "freeze");
  await captureTask(page, "Buy milk");
  await notSavedYet(page);

  await takeStep(page, "unfreeze");

  await upToDate(page, changesOverIn);
  await saved(page);
  await expect(page.getByText(/^Foyer is moving to its new app/)).toBeHidden();
});
