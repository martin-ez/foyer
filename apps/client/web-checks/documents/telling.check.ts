import { expect, test } from "@playwright/test";
import { oneViewport } from "../browser";
import { saveScreenshot } from "../screenshot";
import {
  bundleBuildTimeout,
  goTo,
  menuOf,
  openMenu,
  openNewApp,
  type PageConnection,
  rowOf,
  titleOf,
  untilNothingMoves,
} from "./new-app";

let connection: PageConnection;

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  connection = await openNewApp(page);
});

test("a message can be undone, and leaves on its own", { tag: oneViewport }, async ({ page }) => {
  await rowOf(page, "Order the goose").click();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  await untilNothingMoves(page);
  await page
    .getByRole("button", { name: "Add a line" })
    .or(page.getByRole("textbox", { name: "Title" }))
    .first()
    .click();
  await page.getByRole("button", { name: "Space: Christmas" }).click();
  await page.getByRole("radio", { name: "Home" }).click();
  const message = page.getByRole("status");
  await expect(message).toContainText("“Order the goose” is in Home");
  await message.getByRole("button", { name: "Undo" }).click();
  await expect(message).toHaveText("", { timeout: 8000 });
  await expect(page.getByRole("button", { name: "Christmas" }).first()).toBeVisible();
});

test("ticking counts, and being offline says how many changes wait", async ({ page }, testInfo) => {
  await connection.goOffline();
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
  await connection.goOffline();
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

  await page.getByRole("button", { name: "Sign out" }).click();
  await question.getByRole("button", { name: "Stay signed in" }).click();
  await expect(question).toBeHidden();
  await expect(page.getByRole("status")).toHaveText("");
  await page.getByRole("button", { name: "Sign out" }).click();
  await connection.letThrough();
  await question.getByRole("button", { name: "Sign out anyway" }).click();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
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

test("being back takes the Offline sign away", { tag: oneViewport }, async ({ page }) => {
  const sign = page.getByRole("button", { name: "Offline", exact: true });
  await expect(sign).toBeHidden();
  await connection.goOffline();
  await expect(sign).toBeVisible();
  await connection.comeBack();
  await expect(sign).toBeHidden();
});

test("search shows what was opened lately, says when it finds nothing, and closes", {
  tag: oneViewport,
}, async ({ page }) => {
  await rowOf(page, "Order the goose").click();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  await page.goBack();
  await expect(titleOf(page, "Today")).toBeVisible();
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
