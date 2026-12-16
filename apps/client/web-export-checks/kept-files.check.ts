import { expect, test } from "@playwright/test";
import { oneViewport } from "../web-checks/browser";
import { openCard, upToDateAmongTheCards } from "../web-checks/moving";
import { saveScreenshot } from "../web-checks/screenshot";
import { signIn } from "../web-checks/sign-in";
import { viewTitle } from "../web-checks/tasks";
import { backIntoSight, countTakeovers, scriptsInPage, takenOver } from "./kept-files";
import { current, deploy, earlier, scriptsOf } from "./versions";

test.beforeEach(async ({ page }) => {
  await countTakeovers(page);
});

test("opens from the files it keeps, and from the open after a deploy on the new version", {
  tag: oneViewport,
}, async ({ page }) => {
  await deploy(earlier);
  await signIn(page);
  await expect(viewTitle(page)).toHaveText("Today");
  await takenOver(page);

  await deploy(current);
  await page.reload();
  await expect(viewTitle(page)).toHaveText("Today");
  expect(await scriptsInPage(page)).toEqual(scriptsOf(earlier));

  await takenOver(page);
  await page.reload();
  await expect(viewTitle(page)).toHaveText("Today");
  expect(await scriptsInPage(page)).toEqual(scriptsOf(current));
  await upToDateAmongTheCards(page);
});

test("keeps opening views on the version it opened on, once a deploy takes over its files", {
  tag: oneViewport,
}, async ({ page }) => {
  await deploy(earlier);
  await signIn(page);
  await expect(viewTitle(page)).toHaveText("Today");
  await takenOver(page);

  await deploy(current);
  await backIntoSight(page);
  await takenOver(page, 2);
  await page.evaluate(() => Object.assign(window, { notReloaded: true }));

  await openCard(page, "Inbox");

  await expect(viewTitle(page)).toHaveText("Inbox");
  expect(await page.evaluate(() => Reflect.get(window, "notReloaded"))).toBe(true);
  await upToDateAmongTheCards(page);
});

test("opens without a connection, from the files it keeps", async ({ page, context }, testInfo) => {
  await deploy(current);
  await signIn(page);
  await expect(viewTitle(page)).toHaveText("Today");
  await takenOver(page);

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByText(/^Couldn't reach the backend/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(await scriptsInPage(page)).toEqual(scriptsOf(current));
  await saveScreenshot(page, testInfo, "offline-open");
});
