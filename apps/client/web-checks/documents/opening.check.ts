import { newAppAddress } from "@foyer/shared/documents";
import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "../browser";
import { saveScreenshot } from "../screenshot";
import { member, signIn } from "../sign-in";

const bundleBuildTimeout = 120_000;

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 30_000);
});

function emptyPage(page: Page) {
  return page.getByText("Nothing here yet.");
}

test("the new app opens at its own address once someone signs in", async ({ page }, testInfo) => {
  await page.goto(newAppAddress);
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible({
    timeout: bundleBuildTimeout,
  });
  await saveScreenshot(page, testInfo, "new-app-signed-out");

  await signIn(page, member, newAppAddress);

  await expect(emptyPage(page)).toBeVisible();
  await expect(page).toHaveURL(newAppAddress);
  await saveScreenshot(page, testInfo, "new-app");
});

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

  await expect(emptyPage(page)).toBeVisible({ timeout: bundleBuildTimeout });
});

test("the new app says why signing in didn't work", { tag: oneViewport }, async ({ page }) => {
  await signIn(page, "someone@example.com", newAppAddress);

  await expect(page.getByText("That Google account isn't part of this household.")).toBeVisible({
    timeout: bundleBuildTimeout,
  });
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

  await expect(emptyPage(page)).toBeVisible();
});

test("the new app opens as whoever was signed in when the backend can't be reached", {
  tag: oneViewport,
}, async ({ page }) => {
  await signIn(page, member, newAppAddress);
  await expect(emptyPage(page)).toBeVisible({ timeout: bundleBuildTimeout });
  await page.route("**/foyer.session.v1.SessionService/*", (route) => route.abort());

  await page.reload();

  await expect(emptyPage(page)).toBeVisible({ timeout: bundleBuildTimeout });
});
