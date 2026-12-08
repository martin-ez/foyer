import { expect, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { dayPage } from "./calendar-pages";
import { showAllCards } from "./moving";
import { describeDayInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { upToDate } from "./sync-status";
import { viewTitle } from "./tasks";

const bundleBuildTimeout = 120_000;

test("the app opens, signs in and shows today, then a day's page", async ({ page }, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 30_000);

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible({
    timeout: bundleBuildTimeout,
  });
  await expect(page.getByRole("button", { name: "Sign in without Google" })).toHaveCount(0);

  await signIn(page);
  await upToDate(page);
  await expect(page.getByRole("button", { name: "Eraser" })).toHaveCount(0);
  await expect(viewTitle(page)).toHaveText("Today");
  await saveScreenshot(page, testInfo, "first-page");
  const onPhone = testInfo.project.name === "phone";
  if (onPhone) await page.getByRole("button", { name: "Next day" }).click();
  await expect(dayPage(page, await describeDayInBrowser(page, onPhone ? 1 : 0))).toBeVisible();

  await showAllCards(page);
  await page.getByRole("button", { name: "Account" }).click();
  await expect(page.getByText(/^Signed in as /)).toBeVisible();
});

test("says why sign-in didn't work once it returns to the app", { tag: oneViewport }, async ({
  page,
}) => {
  test.setTimeout(bundleBuildTimeout + 30_000);

  await page.goto("/?sign-in-error=not-in-household");

  await expect(page.getByText("That Google account isn't part of this household.")).toBeVisible({
    timeout: bundleBuildTimeout,
  });
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
});
