import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "../web-checks/browser";
import { captureField, captureGone, closeCapture, openCapture } from "../web-checks/capture";
import {
  allCardsHeading,
  openCard,
  openCardAmongTheCards,
  showAllCards,
  upToDateAmongTheCards,
} from "../web-checks/moving";
import { saveScreenshot } from "../web-checks/screenshot";
import { signIn } from "../web-checks/sign-in";
import { captureTask, closeItem, itemLayer, taskRow, viewTitle } from "../web-checks/tasks";
import { backIntoSight, countTakeovers, outOfSight, scriptsInPage, takenOver } from "./kept-files";
import { current, deploy, earlier, scriptsOf } from "./versions";

test.beforeEach(async ({ page }) => {
  await countTakeovers(page);
});

async function signedInAndDeployedUnder(page: Page) {
  await deploy(earlier);
  await signIn(page);
  await expect(viewTitle(page)).toHaveText("Today");
  await takenOver(page);
  await deploy(current);
  await backIntoSight(page);
  await takenOver(page, 2);
}

async function staysOutOfSight(page: Page) {
  await page.evaluate(() => Object.assign(window, { notReloaded: true }));
  await outOfSight(page);
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => Reflect.get(window, "notReloaded"))).toBe(true);
  expect(await scriptsInPage(page)).toEqual(scriptsOf(earlier));
  await backIntoSight(page);
}

async function reloadsOutOfSight(page: Page) {
  const reloaded = page.waitForEvent("load");
  await outOfSight(page);
  await reloaded;
  expect(await scriptsInPage(page)).toEqual(scriptsOf(current));
}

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

test("reloads into a deploy that took over once out of sight, unless the capture is open", {
  tag: oneViewport,
}, async ({ page }) => {
  await signedInAndDeployedUnder(page);
  await openCapture(page);
  await captureField(page).fill("Post the parcel");
  await captureField(page).blur();

  await staysOutOfSight(page);
  await expect(captureField(page)).toHaveValue("Post the parcel");
  await closeCapture(page);
  await captureGone(page);
  await reloadsOutOfSight(page);

  await expect(viewTitle(page)).toHaveText("Today");
  await upToDateAmongTheCards(page);
});

test("waits to reload into a deploy while changes are unsaved or an item is open", {
  tag: oneViewport,
}, async ({ page, context }) => {
  await signedInAndDeployedUnder(page);
  await openCard(page, "Inbox");
  await context.setOffline(true);
  await captureTask(page, "Post the parcel");
  await captureGone(page);

  await staysOutOfSight(page);
  await context.setOffline(false);
  await upToDateAmongTheCards(page);
  await taskRow(page, "Post the parcel").click();
  await expect(itemLayer(page, "Post the parcel")).toBeVisible();
  await staysOutOfSight(page);
  await closeItem(page, "Post the parcel");
  await reloadsOutOfSight(page);

  await expect(viewTitle(page)).toHaveText("Inbox");
  await expect(taskRow(page, "Post the parcel")).toBeVisible();
});

test("opens signed in without a connection, and adds to the inbox it kept until it's back", async ({
  page,
  context,
}, testInfo) => {
  await deploy(current);
  await signIn(page);
  await expect(viewTitle(page)).toHaveText("Today");
  await takenOver(page);
  await upToDateAmongTheCards(page);

  await context.setOffline(true);
  await page.reload();

  await expect(viewTitle(page)).toHaveText("Today");
  expect(await scriptsInPage(page)).toEqual(scriptsOf(current));
  await saveScreenshot(page, testInfo, "offline-open");
  await captureTask(page, "Post the parcel");
  await captureGone(page);
  await showAllCards(page);
  await expect(page.getByText(/^Offline\. /)).toBeVisible();
  await openCardAmongTheCards(page, "Inbox");
  await expect(taskRow(page, "Post the parcel")).toBeVisible();
  await saveScreenshot(page, testInfo, "offline-capture");

  await context.setOffline(false);
  await upToDateAmongTheCards(page);
  await page.reload();
  await expect(taskRow(page, "Post the parcel")).toBeVisible();
});

test("opens on the backend it couldn't reach without a connection, once the member signed out", {
  tag: oneViewport,
}, async ({ page, context }) => {
  await deploy(current);
  await signIn(page);
  await expect(viewTitle(page)).toHaveText("Today");
  await takenOver(page);
  await upToDateAmongTheCards(page);
  await showAllCards(page);
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByText(/^Couldn't reach the backend/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(allCardsHeading(page)).toHaveCount(0);
});
