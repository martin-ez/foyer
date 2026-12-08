import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { showAllCards } from "./moving";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { upToDate } from "./sync-status";

async function openUsage(page: Page) {
  await signIn(page);
  await upToDate(page);
  await showAllCards(page);
  await page.getByRole("button", { name: "Account" }).click();
  const menu = page.getByRole("dialog", { name: "Account" });
  await menu.getByRole("button", { name: "Usage" }).click();
  return menu;
}

test("opens Usage from the account menu, with the numbers a backend without Cloudflare's analytics reads", async ({
  page,
}, testInfo) => {
  const menu = await openUsage(page);

  const updates = menu.getByRole("group", { name: "Real-time updates" });
  await expect(updates.getByText(/^[\d,]+ of 33,333 today$/)).toBeVisible();
  await expect(
    menu.getByText("The numbers for requests, storage, saves and reads aren't available here."),
  ).toBeVisible();
  await expect(
    menu.getByText(/^Read at .+, a few minutes behind\. Today's limits start again at .+\.$/),
  ).toBeVisible();
  await saveScreenshot(page, testInfo, "usage-without-analytics");

  await menu.getByRole("button", { name: "Hide usage" }).click();
  await expect(updates).toBeHidden();
});

test("shows each of the account's numbers against its limit, with the preview's part", async ({
  page,
}, testInfo) => {
  await page.route("**/foyer.usage.v1.UsageService/GetUsage", (route) =>
    route.fulfill({
      contentType: "application/json",
      json: {
        requests: { used: "61250", fromPreview: "4100", limit: "100000" },
        realtimeUpdates: { used: "1840", limit: "33333" },
        storage: { used: "352256", fromPreview: "40960", limit: "5000000000" },
        saves: { used: "100000", fromPreview: "98200", limit: "100000" },
        reads: { used: "27000", limit: "5000000" },
        readAt: new Date().toISOString(),
        resetsAt: new Date(Date.UTC(2030, 0, 1)).toISOString(),
      },
    }),
  );

  const menu = await openUsage(page);

  const requests = menu.getByRole("group", { name: "Requests" });
  await expect(requests.getByText("61,250 of 100,000 today")).toBeVisible();
  await expect(requests.getByText("4,100 from the preview")).toBeVisible();
  await expect(
    menu.getByRole("group", { name: "Storage" }).getByText("352 KB of 5 GB stored"),
  ).toBeVisible();
  await expect(
    menu.getByRole("group", { name: "Saves" }).getByText("100,000 of 100,000 today"),
  ).toBeVisible();
  await expect(menu.getByText(/aren't available here/)).toBeHidden();
  await saveScreenshot(page, testInfo, "usage");
});

test("says why when the numbers can't be read", { tag: oneViewport }, async ({ page }) => {
  await page.route("**/foyer.usage.v1.UsageService/GetUsage", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      json: { code: "unavailable", message: "The backend is restarting" },
    }),
  );

  const menu = await openUsage(page);

  await expect(
    menu.getByText("Couldn't read the numbers: The backend is restarting"),
  ).toBeVisible();
});
