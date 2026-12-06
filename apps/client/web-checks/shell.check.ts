import { expect, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { allCardsHeading, card, openCard, showAllCards } from "./moving";
import { dayTitleInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { upToDate } from "./sync-status";
import { bundleBuildTimeout, pageTitle } from "./tasks";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await signIn(page);
  await upToDate(page);
});

test("opens on Today, and each card's view at its own address", async ({ page }, testInfo) => {
  await expect(page).toHaveURL(/\/today$/);
  await expect(pageTitle(page)).toHaveText("Today");
  await saveScreenshot(page, testInfo, "today");

  await openCard(page, "Calendar");
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(pageTitle(page)).toHaveText(await dayTitleInBrowser(page, 0));
  await openCard(page, "Inbox");
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(pageTitle(page)).toHaveText(/^Inbox, page \d+$/);
});

test("opens each card's view from its address, and goes back through them", {
  tag: oneViewport,
}, async ({ page }) => {
  const today = await dayTitleInBrowser(page, 0);

  await page.goto("/inbox");
  await expect(pageTitle(page)).toHaveText(/^Inbox, page \d+$/);
  await page.reload();
  await upToDate(page);
  await expect(pageTitle(page)).toHaveText(/^Inbox, page \d+$/);
  await page.goto("/calendar");
  await expect(pageTitle(page)).toHaveText(today);
  await page.goto("/");
  await expect(page).toHaveURL(/\/today$/);
  await expect(pageTitle(page)).toHaveText("Today");
  await page.goto("/somewhere-foyer-never-was");
  await expect(page).toHaveURL(/\/today$/);

  await openCard(page, "Calendar");
  await openCard(page, "Inbox");
  await page.goBack();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(pageTitle(page)).toHaveText(today);
});

test("says so when a space's address names no space it has", { tag: oneViewport }, async ({
  page,
}) => {
  await page.goto("/spaces/no-such-space");

  await expect(pageTitle(page)).toHaveText("Space");
  await expect(
    page.getByText("This space isn't here. It may no longer be shared with you."),
  ).toBeVisible();
});

test("opens another space from the spaces, at its own address", async ({ page }) => {
  await openCard(page, "Inbox");
  await page.getByRole("button", { name: "Spaces", exact: true }).click();
  await page.getByRole("button", { name: /^Open Personal/ }).click();

  await expect(page).toHaveURL(/\/spaces\/[^/]+$/);
  await expect(pageTitle(page)).toHaveText(/^Personal.*, page \d+$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/inbox$/);
});

test("keeps the day the Calendar showed while another view is in front", {
  tag: oneViewport,
}, async ({ page }) => {
  await openCard(page, "Calendar");
  await page.getByRole("button", { name: "Next day" }).click();
  const tomorrow = await dayTitleInBrowser(page, 1);
  await expect(pageTitle(page)).toHaveText(tomorrow);

  await openCard(page, "Inbox");
  await expect(pageTitle(page)).toHaveText(/^Inbox, page \d+$/);
  await openCard(page, "Calendar");

  await expect(pageTitle(page)).toHaveText(tomorrow);
});

test("shows and hides the account menu among the cards, and signs out from it", async ({
  page,
}, testInfo) => {
  await showAllCards(page);

  await page.getByRole("button", { name: "Account" }).click();
  await expect(page.getByText(/^Signed in as /)).toBeVisible();
  await expect(page.getByText(/backend: storage/)).toBeVisible();
  await saveScreenshot(page, testInfo, "account-menu");
  await page.getByRole("button", { name: "Account" }).click();
  await expect(page.getByText(/^Signed in as /)).toBeHidden();
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();

  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await expect(allCardsHeading(page)).toBeHidden();
  await expect(card(page, "Today")).toHaveCount(0);
});

test("says it's waiting for the spaces until the household sends them", {
  tag: oneViewport,
}, async ({ browser }) => {
  const context = await browser.newContext(test.info().project.use);
  const page = await context.newPage();
  await page.routeWebSocket(/\/sync$/, () => {});
  await signIn(page);

  await page.goto("/inbox");

  await expect(page.getByText("Waiting for the household's spaces…")).toBeVisible({
    timeout: bundleBuildTimeout,
  });
  await context.close();
});
