import { newAppAddress } from "@foyer/shared/documents";
import { expect, test } from "@playwright/test";
import { oneViewport, onlyPhone } from "../browser";
import { saveScreenshot } from "../screenshot";
import { member, signIn } from "../sign-in";
import { bundleBuildTimeout, openAddress, openAddressOf, openNewApp, titleOf } from "./new-app";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 30_000);
});

test("the new app opens on Today once someone signs in", async ({ page }, testInfo) => {
  await page.goto(newAppAddress);
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible({
    timeout: bundleBuildTimeout,
  });
  await saveScreenshot(page, testInfo, "new-app-signed-out");

  await signIn(page, member, newAppAddress);

  await expect(titleOf(page, "Today")).toBeVisible();
  await expect(page).toHaveURL(`${newAppAddress}/today`);
  await expect(page).toHaveTitle("Today · Foyer");
  await saveScreenshot(page, testInfo, "new-app-today");
});

test("the new app looks as its boards do in the dark", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn(page, member, newAppAddress);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  await saveScreenshot(page, testInfo, "new-app-today-dark");
});

test(
  "a page keeps clear of what the phone draws at its screen's edges, told only after it opened",
  {
    tag: onlyPhone,
  },
  async ({ page }, testInfo) => {
    await openNewApp(page);
    const { height = 0 } = page.viewportSize() ?? {};
    const statusBar = 59;
    const homeIndicator = 34;

    const browser = await page.context().newCDPSession(page);
    await browser.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top: statusBar, bottom: homeIndicator },
    });

    const menu = page.getByRole("button", { name: "Open the menu" });
    await expect.poll(async () => (await menu.boundingBox())?.y).toBeGreaterThanOrEqual(statusBar);
    const add = await page.getByRole("button", { name: "Add something" }).boundingBox();
    expect((add?.y ?? height) + (add?.height ?? 0)).toBeLessThanOrEqual(height - homeIndicator);
    await saveScreenshot(page, testInfo, "new-app-clear-of-screen-edges");
  },
);

test("the new app's button signs in with Google and comes back to the new app", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.route("**/auth/google?*", (route) => route.abort());
  await page.goto(newAppAddress);
  const signingIn = page.waitForRequest("**/auth/google?*");
  await page
    .getByRole("button", { name: "Sign in with Google" })
    .click({ timeout: bundleBuildTimeout });

  const { searchParams } = new URL((await signingIn).url());
  expect(searchParams.get("return")).toBe(newAppAddress);
});

test("the new app takes the session of someone signed in to today's app", {
  tag: oneViewport,
}, async ({ page }) => {
  await signIn(page);
  await page.goto(newAppAddress);

  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
});

test("the new app says why signing in didn't work", async ({ page }, testInfo) => {
  await signIn(page, "someone@example.com", newAppAddress);

  await expect(page.getByRole("alert")).toHaveText(
    "That Google account isn’t part of this household. Try another one.",
    { timeout: bundleBuildTimeout },
  );
  await saveScreenshot(page, testInfo, "new-app-another-account");
  await expect(page).toHaveURL(newAppAddress);
});

test("the new app tries again when the backend couldn't be reached", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.route("**/foyer.session.v1.SessionService/*", (route) => route.abort());
  await signIn(page, member, newAppAddress);
  const tryAgain = page.getByRole("button", { name: "Try again" });
  await expect(tryAgain).toBeVisible({ timeout: bundleBuildTimeout });

  await page.unroute("**/foyer.session.v1.SessionService/*");
  await tryAgain.click();

  await expect(titleOf(page, "Today")).toBeVisible();
});

test("the new app opens as whoever was signed in when the backend can't be reached", {
  tag: oneViewport,
}, async ({ page }) => {
  await signIn(page, member, newAppAddress);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  await page.route("**/foyer.session.v1.SessionService/*", (route) => route.abort());

  await page.reload();

  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
});

test("an address opens the page it names, with the pages above it to go back to", {
  tag: oneViewport,
}, async ({ page }) => {
  await openNewApp(page);
  await openAddressOf(page, "Roast goose");
  await expect(titleOf(page, "Roast goose")).toBeVisible();
  await page.goBack();
  await expect(titleOf(page, "Roast goose")).toHaveCount(0);
  await expect(titleOf(page, "Dinner menu")).toBeVisible();
  await page.goBack();
  await expect(titleOf(page, "Dinner menu")).toHaveCount(0);
  await expect(titleOf(page, "Christmas")).toBeVisible();
});

test("an address that names nothing opens Today and says so", {
  tag: oneViewport,
}, async ({ page }) => {
  await signIn(page, member, newAppAddress);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  await openAddress(page, "gone");
  await expect(titleOf(page, "Today")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("There’s nothing at that address");
});

test("the new app opens where someone left it, and on Today after an hour", {
  tag: oneViewport,
}, async ({ page, context }) => {
  await openNewApp(page);
  await openAddressOf(page, "Order the goose");
  await expect(titleOf(page, "Order the goose")).toBeVisible();

  const soon = await context.newPage();
  await soon.goto(newAppAddress);
  await expect(titleOf(soon, "Order the goose")).toBeVisible();
  await soon.close();

  const later = await context.newPage();
  await later.clock.install({ time: Date.now() + 2 * 60 * 60 * 1000 });
  await later.goto(newAppAddress);
  await expect(titleOf(later, "Today")).toBeVisible();
});
