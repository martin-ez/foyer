import { expect, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { paperPile, show } from "./calendar-pages";
import { allCardsHeading, card, openCard, showAllCards } from "./moving";
import { dayTitleInBrowser, describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { housemate, signIn } from "./sign-in";
import { upToDate } from "./sync-status";
import { bundleBuildTimeout, captureTask, viewTitle } from "./tasks";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await signIn(page);
  await upToDate(page);
});

test("opens on the Calendar on today, and each card's view at its own address", async ({
  page,
}, testInfo) => {
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(viewTitle(page)).toHaveText("Today");
  if (testInfo.project.name === "phone") await expect(paperPile(page)).toBeVisible();
  else await expect(page.getByRole("radio", { name: "Day" })).toBeChecked();
  await saveScreenshot(page, testInfo, "today");

  await openCard(page, "Inbox");
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(viewTitle(page)).toHaveText("Inbox");
  await openCard(page, "Calendar");
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(viewTitle(page)).toHaveText("Today");
});

test("opens each card's view from its address, and goes back through them", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.goto("/inbox");
  await expect(viewTitle(page)).toHaveText("Inbox");
  await page.reload();
  await upToDate(page);
  await expect(viewTitle(page)).toHaveText("Inbox");
  await page.goto("/calendar");
  await expect(viewTitle(page)).toHaveText("Today");
  for (const address of ["/", "/today", "/somewhere-foyer-never-was"]) {
    await page.goto(address);
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(viewTitle(page)).toHaveText("Today");
  }

  await openCard(page, "Inbox");
  await page.goBack();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(viewTitle(page)).toHaveText("Today");
});

test("says so when a space's address names no space it has", { tag: oneViewport }, async ({
  page,
}) => {
  await page.goto("/spaces/no-such-space");

  await expect(viewTitle(page)).toHaveText("Space");
  await expect(
    page.getByText("This space isn't here. It may no longer be shared with you."),
  ).toBeVisible();
});

test("opens a space's view from its card, at its own address", async ({ page }) => {
  await openCard(page, "Inbox");
  await openCard(page, "Personal");

  await expect(page).toHaveURL(/\/spaces\/[^/]+$/);
  await expect(viewTitle(page)).toHaveText(/^Personal/);
  await page.goBack();
  await expect(page).toHaveURL(/\/inbox$/);
});

test("keeps the day the Calendar showed while another view is in front", {
  tag: oneViewport,
}, async ({ page }) => {
  await openCard(page, "Calendar");
  await page.getByRole("button", { name: "Next day" }).click();
  const tomorrow = await dayTitleInBrowser(page, 1);
  await expect(viewTitle(page)).toHaveText(tomorrow);

  await openCard(page, "Inbox");
  await expect(viewTitle(page)).toHaveText("Inbox");
  await openCard(page, "Calendar");

  await expect(viewTitle(page)).toHaveText(tomorrow);
});

test("keeps the week the Calendar was left on, while another view is in front and in its address", async ({
  page,
}, testInfo) => {
  const nextWeek = await describeWeekInBrowser(page, 1);
  await show(page, "Week");
  await page.getByRole("button", { name: "Next week" }).click();
  await expect(viewTitle(page)).toHaveText("Next week");
  await expect(page).toHaveURL(/\/calendar\?span=week&date=\d{4}-\d{2}-\d{2}$/);
  const address = page.url();

  await openCard(page, "Inbox");
  await expect(viewTitle(page)).toHaveText("Inbox");
  await openCard(page, "Calendar");
  await expect(viewTitle(page)).toHaveText("Next week");
  await expect(page).toHaveURL(address);

  await page.reload();
  await upToDate(page);
  await expect(viewTitle(page)).toHaveText("Next week");
  if (testInfo.project.name !== "phone") {
    await expect(page.getByRole("radio", { name: "Week" })).toBeChecked();
  }
  await expect(page.getByLabel(nextWeek, { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "calendar-week-reloaded");

  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(viewTitle(page)).toHaveText("This week");
  await expect(page).toHaveURL(/\/calendar\?span=week$/);
  await show(page, "Day");
  await expect(viewTitle(page)).toHaveText("Today");
  await expect(page).toHaveURL(/\/calendar$/);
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
  await expect(card(page, "Calendar")).toHaveCount(0);
});

test("captures to the spaces it kept before the household sends them, and keeps them from another member", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.routeWebSocket(/\/sync$/, () => {});
  await page.reload();

  await captureTask(page, "Call the plumber");
  await signIn(page, housemate);
  await page.goto("/inbox");

  await expect(page.getByText("Waiting for the household's spaces…")).toBeVisible();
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
