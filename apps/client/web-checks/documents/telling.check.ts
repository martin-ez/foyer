import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "../browser";
import { saveScreenshot } from "../screenshot";
import {
  bundleBuildTimeout,
  goTo,
  menuOf,
  openMenu,
  openNewApp,
  rowOf,
  titleOf,
  untilNothingMoves,
} from "./new-app";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await openNewApp(page);
});

test("a message can be undone, and leaves on its own", { tag: oneViewport }, async ({ page }) => {
  await openThingsToTry(page);
  await page.getByRole("button", { name: "Move something" }).click();
  const message = page.getByRole("status");
  await expect(message).toContainText("“Buy more ribbon” is in Home");
  await message.getByRole("button", { name: "Undo" }).click();
  await expect(message).toHaveText("“Buy more ribbon” is back in Christmas");
  await expect(message).toHaveText("", { timeout: 8000 });
});

test("ticking counts, and being offline says how many changes wait", async ({ page }, testInfo) => {
  await openThingsToTry(page);
  await page.getByRole("button", { name: "Go offline" }).click();
  await page.goBack();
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

test("an item ticked on its page is ticked in its list, and counts no more in the menu", {
  tag: oneViewport,
}, async ({ page }) => {
  await openMenu(page);
  const today = menuOf(page).getByRole("button", { name: "Today" });
  await expect(today).toHaveText("Today7");
  await page.keyboard.press("Escape");

  await rowOf(page, "Order the goose").click();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  await untilNothingMoves(page);
  await page.getByRole("button", { name: "Tick Order the goose" }).click();
  await expect(page.getByRole("button", { name: "Untick Order the goose" })).toBeVisible();
  await page.goBack();
  const untick = page.getByRole("button", { name: "Untick Order the goose" });
  await expect(titleOf(page, "Today")).toBeVisible();
  await untilNothingMoves(page);
  await openMenu(page);
  await expect(today).toHaveText("Today6");

  await page.keyboard.press("Escape");
  await untick.click();
  await openMenu(page);
  await expect(today).toHaveText("Today7");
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

test("search shows what was opened lately, says when it finds nothing, and closes", {
  tag: oneViewport,
}, async ({ page }) => {
  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "Search" }).click();
  const search = page.getByRole("dialog", { name: "Search" });
  await expect(search).toContainText("Opened lately");
  await expect(search.getByRole("link").first()).toBeVisible();
  await expect(search.getByRole("textbox")).toBeFocused();

  await search.getByRole("textbox").fill("no such words");
  await expect(search).toContainText("Nothing has those words.");
  await expect(search.getByRole("link")).toHaveCount(0);

  await search.getByRole("button", { name: "Close" }).click();
  await expect(search).toBeHidden();
  await expect(titleOf(page, "Today")).toBeVisible();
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

async function openThingsToTry(page: Page) {
  await goTo(page, "Home");
  await page.getByRole("link", { name: "Things to try" }).click();
  await expect(titleOf(page, "Things to try")).toBeVisible();
  await untilNothingMoves(page);
}
