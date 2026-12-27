import { type Browser, expect, type Page, type TestInfo, test } from "@playwright/test";
import { addMadeUpPages, fieldOf, goTo, stopTyping, titleOf } from "../web-checks/app";
import { oneViewport } from "../web-checks/browser";
import { photosOf, picturesOn } from "../web-checks/photos";
import { saveScreenshot } from "../web-checks/screenshot";
import { signIn } from "../web-checks/sign-in";
import { backIntoSight, countTakeovers, outOfSight, scriptsInPage, takenOver } from "./kept-files";
import { current, deploy, earlier, scriptsOf } from "./versions";

test.beforeEach(async ({ page }) => {
  await countTakeovers(page);
});

async function opensOnToday(page: Page) {
  await expect(titleOf(page, "Today")).toBeVisible();
}

async function signedInOnEarlier(page: Page) {
  await deploy(earlier);
  await signIn(page);
  await opensOnToday(page);
  await takenOver(page);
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

async function addLine(page: Page, text: string) {
  await page.getByRole("button", { name: "Add something" }).click();
  await expect(page.locator("textarea:focus")).toBeVisible();
  await page.keyboard.type(text);
}

async function pickSlowPhoto(page: Page): Promise<() => Promise<void>> {
  const files = await photosOf(page, "#7d9a63");
  const ready = await page.evaluateHandle(() => {
    const read = window.createImageBitmap;
    const { promise, resolve } = Promise.withResolvers<void>();
    const slowly = async (...asked: Parameters<typeof read>) => {
      await promise;
      return read(...asked);
    };
    Object.assign(window, { createImageBitmap: slowly });
    return { resolve };
  });
  await page.getByRole("button", { name: "Add something" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a picture" }).click();
  await (await chooser).setFiles(files);
  await expect(page.getByText("Getting it ready…").first()).toBeVisible();
  return () => ready.evaluate(({ resolve }) => resolve());
}

async function othersSee(browser: Browser, testInfo: TestInfo, text: string) {
  const context = await browser.newContext(testInfo.project.use);
  const other = await context.newPage();
  await signIn(other);
  await opensOnToday(other);
  await goTo(other, "Christmas");
  await fieldOf(other, text);
  await context.close();
}

test("opens from the files it keeps, and from the open after a deploy on the new version", {
  tag: oneViewport,
}, async ({ page }) => {
  await signedInOnEarlier(page);

  await deploy(current);
  await page.reload();
  await opensOnToday(page);
  expect(await scriptsInPage(page)).toEqual(scriptsOf(earlier));

  await takenOver(page);
  await page.reload();
  await opensOnToday(page);
  expect(await scriptsInPage(page)).toEqual(scriptsOf(current));
});

test("stays on the version it opened on while in sight, once a deploy takes over its files", {
  tag: oneViewport,
}, async ({ page }) => {
  await signedInOnEarlier(page);
  await deploy(current);
  await backIntoSight(page);
  await takenOver(page, 2);

  await goTo(page, "Settings");

  expect(await scriptsInPage(page)).toEqual(scriptsOf(earlier));
});

test("reloads into a deploy that took over once out of sight, unless someone is typing", {
  tag: oneViewport,
}, async ({ page }) => {
  await signedInOnEarlier(page);
  await addMadeUpPages(page);
  await goTo(page, "Christmas");
  await deploy(current);
  await addLine(page, "Post the parcel");
  await backIntoSight(page);
  await takenOver(page);

  await staysOutOfSight(page);
  await stopTyping(page);
  await reloadsOutOfSight(page);

  await expect(titleOf(page, "Christmas")).toBeVisible();
  await fieldOf(page, "Post the parcel");
});

test("reloads into a deploy that took over only once a photo on its way is on its page", {
  tag: oneViewport,
}, async ({ page }) => {
  await signedInOnEarlier(page);
  await addMadeUpPages(page);
  await goTo(page, "Christmas");
  await deploy(current);
  const letPhotoCome = await pickSlowPhoto(page);
  await stopTyping(page);
  await backIntoSight(page);
  await takenOver(page);

  await staysOutOfSight(page);
  await letPhotoCome();
  await expect(picturesOn(page)).toHaveCount(1);
  await stopTyping(page);
  await reloadsOutOfSight(page);

  await expect(titleOf(page, "Christmas")).toBeVisible();
  await expect(picturesOn(page)).toHaveCount(1);
});

test("opens signed in without a connection, and sends what's written there once it's back", async ({
  page,
  context,
  browser,
}, testInfo) => {
  await deploy(current);
  await signIn(page);
  await opensOnToday(page);
  await takenOver(page);
  await addMadeUpPages(page);

  await context.setOffline(true);
  await page.reload();
  await opensOnToday(page);
  expect(await scriptsInPage(page)).toEqual(scriptsOf(current));
  await goTo(page, "Christmas");
  await addLine(page, "Post the parcel");
  await stopTyping(page);
  await saveScreenshot(page, testInfo, "offline");
  await page.reload();
  await fieldOf(page, "Post the parcel");

  await context.setOffline(false);
  await othersSee(browser, testInfo, "Post the parcel");
});

test("asks to try again without a connection, once the member signed out", {
  tag: oneViewport,
}, async ({ page, context }) => {
  await deploy(current);
  await signIn(page);
  await opensOnToday(page);
  await takenOver(page);
  await goTo(page, "Settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByRole("alert")).toContainText("Foyer can’t be reached");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(titleOf(page, "Today")).toHaveCount(0);
});
