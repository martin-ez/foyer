import { expect, test } from "@playwright/test";
import { oneViewport } from "../web-checks/browser";
import {
  cardsCameIn,
  openCard,
  openCardAmongTheCards,
  upToDateAmongTheCards,
} from "../web-checks/moving";
import { saveScreenshot } from "../web-checks/screenshot";
import { signIn } from "../web-checks/sign-in";
import { viewTitle } from "../web-checks/tasks";
import { current, deploy, earlier, missingInbox } from "./versions";

test.use({ serviceWorkers: "block" });

test("without kept files, reloads into the new version when it opens a view whose file a deploy replaced", async ({
  page,
}, testInfo) => {
  await deploy(earlier);
  await signIn(page);
  await expect(viewTitle(page)).toHaveText("Today");
  await upToDateAmongTheCards(page);

  await deploy(current);
  const reloaded = page.waitForEvent("load", { timeout: 15_000 });
  await openCard(page, "Inbox");
  await reloaded;

  await expect(page).toHaveURL(/\/inbox$/);
  await expect(viewTitle(page)).toHaveText("Inbox");
  await upToDateAmongTheCards(page);
  await saveScreenshot(page, testInfo, "after-deploy");
});

test(
  "without kept files, reloads once for a view's file a deploy is missing, then says so, offers Reload and opens other views",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    await deploy(missingInbox);
    await signIn(page);
    await expect(viewTitle(page)).toHaveText("Today");
    await upToDateAmongTheCards(page);
    let reloads = 0;
    page.on("load", () => {
      reloads += 1;
    });

    await openCard(page, "Inbox");

    await expect(
      page.getByText("This view can't open: one of its files is missing."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
    await expect(page).toHaveURL(/\/inbox$/);
    expect(reloads).toBe(1);
    await saveScreenshot(page, testInfo, "view-file-missing");

    const reloaded = page.waitForEvent("load");
    await page.getByRole("button", { name: "Reload" }).click();
    await reloaded;
    await expect(
      page.getByText("This view can't open: one of its files is missing."),
    ).toBeVisible();
    expect(reloads).toBe(2);

    await page.getByRole("button", { name: "All the cards" }).click();
    await cardsCameIn(page);
    await openCardAmongTheCards(page, "Calendar");
    await expect(page.getByRole("button", { name: "Next day" })).toBeVisible();
    await expect(page.getByText("This view can't open: one of its files is missing.")).toBeHidden();
    expect(reloads).toBe(2);
  },
);

test(
  "without kept files, says a view can't open while offline the first time, without reloading",
  {
    tag: oneViewport,
  },
  async ({ page, context }, testInfo) => {
    await deploy(current);
    await signIn(page);
    await expect(viewTitle(page)).toHaveText("Today");
    await upToDateAmongTheCards(page);
    await page.evaluate(() => Object.assign(window, { notReloaded: true }));

    await context.setOffline(true);
    await openCard(page, "Inbox");

    await expect(
      page.getByText("This view can't open while offline. Reload once you're back online."),
    ).toBeVisible();
    expect(await page.evaluate(() => Reflect.get(window, "notReloaded"))).toBe(true);
    await saveScreenshot(page, testInfo, "view-offline");

    await context.setOffline(false);
    const reloaded = page.waitForEvent("load");
    await page.getByRole("button", { name: "Reload" }).click();
    await reloaded;
    await expect(viewTitle(page)).toHaveText("Inbox");
  },
);
