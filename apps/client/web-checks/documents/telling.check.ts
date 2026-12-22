import { expect, test } from "@playwright/test";
import { oneViewport } from "../browser";
import { saveScreenshot } from "../screenshot";
import { bundleBuildTimeout, goTo, openNewApp, titleOf, untilNothingMoves } from "./new-app";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await openNewApp(page);
});

test("a message can be undone, and leaves on its own", { tag: oneViewport }, async ({ page }) => {
  await goTo(page, "Settings");
  await page.getByRole("button", { name: "Move something" }).click();
  const message = page.getByRole("status");
  await expect(message).toContainText("“Buy more ribbon” is in Home");
  await message.getByRole("button", { name: "Undo" }).click();
  await expect(message).toHaveText("“Buy more ribbon” is back in Christmas");
  await expect(message).toHaveText("", { timeout: 8000 });
});

test("ticking counts, and being offline says how many changes wait", async ({ page }, testInfo) => {
  await goTo(page, "Settings");
  await page.getByRole("button", { name: "Go offline" }).click();
  await goTo(page, "Today");
  await page.getByRole("button", { name: "Tick Pay the plumber" }).click();
  await expect(page.getByRole("button", { name: "Untick Pay the plumber" })).toBeVisible();

  await page.getByRole("button", { name: "Offline", exact: true }).click();
  const card = page.getByRole("dialog", { name: "You’re offline" });
  await expect(card).toContainText("1 change is waiting on this");
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-offline");
  await card.getByRole("button", { name: "Try again" }).click();
  await expect(card.getByRole("button", { name: "Trying…" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
});

test("signing out asks first when changes would be lost, and anything else is a no", async ({
  page,
}, testInfo) => {
  await goTo(page, "Settings");
  await page.getByRole("button", { name: "Go offline" }).click();
  await goTo(page, "Today");
  await page.getByRole("button", { name: "Tick Pay the plumber" }).click();
  await goTo(page, "Settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  const question = page.getByRole("alertdialog", { name: "Sign out?" });
  await expect(question).toContainText("1 change isn’t sent yet. Signing out loses it.");
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-question");

  await page.goBack();
  await expect(question).toBeHidden();
  await expect(titleOf(page, "Settings")).toBeVisible();
});

test("losing the network says so, and being back takes the sign away", {
  tag: oneViewport,
}, async ({ page, context }) => {
  const sign = page.getByRole("button", { name: "Offline", exact: true });
  await expect(sign).toBeHidden();
  await context.setOffline(true);
  await expect(sign).toBeVisible();
  await context.setOffline(false);
  await expect(sign).toBeHidden();
});

test("search finds a page where it lives", { tag: oneViewport }, async ({ page }) => {
  await page.getByRole("button", { name: "Open the menu" }).click();
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("textbox", { name: "Search" }).fill("stuffing");
  await page.getByRole("dialog", { name: "Search" }).getByRole("link").click();
  await expect(titleOf(page, "Apple and sage stuffing")).toBeVisible();
  await page.goBack();
  await expect(titleOf(page, "Roast goose")).toBeVisible();
});
