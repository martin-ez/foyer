import { expect, type Page, test } from "@playwright/test";
import { oneViewport, onlyPhone } from "../browser";
import { saveScreenshot } from "../screenshot";
import { member, signIn } from "../sign-in";
import { dayFromNow } from "./days";
import {
  bundleBuildTimeout,
  goTo,
  idOf,
  menuOf,
  openAddress,
  openAddressOf,
  openMenu,
  openNewApp,
  rowOf,
  stopTyping,
  titleOf,
} from "./new-app";
import { addPictures, openedPicture, picturesOn } from "./photos";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 30_000);
});

test("the new app opens on Today once someone signs in", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible({
    timeout: bundleBuildTimeout,
  });
  await saveScreenshot(page, testInfo, "new-app-signed-out");

  await signIn(page, member);

  await expect(titleOf(page, "Today")).toBeVisible();
  await expect(page).toHaveURL("/today");
  await expect(page).toHaveTitle("Today · Foyer");
  await saveScreenshot(page, testInfo, "new-app-today");
});

test("an old link to the calendar opens Today, and the calendar stays open once reloaded", async ({
  page,
}) => {
  await openNewApp(page);
  await page.goto("/calendar");
  await expect(titleOf(page, "Today")).toBeVisible();
  await expect(page).toHaveURL("/today");

  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "Calendar" }).click();
  await expect(page).toHaveURL("/calendar");
  await page.reload();
  await expect(titleOf(page, dayFromNow(0).month)).toBeVisible();
  await expect(page).toHaveURL("/calendar");
  await page.goBack();
  await expect(titleOf(page, "Today")).toBeVisible();
});

test("the new app looks as its boards do in the dark", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn(page, member);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  await saveScreenshot(page, testInfo, "new-app-today-dark");
});

test("the page is light or dark as Foyer is before any of its code has loaded", async ({
  page,
}) => {
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  const dark = await background();
  await openWithoutCode(page);
  expect(await background()).toBe(dark);

  await openWithCode(page);
  await goTo(page, "Settings");
  await page.getByRole("group", { name: "Look" }).getByRole("button", { name: "Light" }).click();
  await expect.poll(background).not.toBe(dark);
  const light = await background();
  await openWithoutCode(page);
  expect(await background()).toBe(light);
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

test("the colour at the top of the page goes on into the phone's status bar", {
  tag: onlyPhone,
}, async ({ page }) => {
  await openNewApp(page);
  await expectTopToGoOn(page);

  for (const place of ["Inbox", "Garden", "Calendar"]) {
    await openMenu(page);
    await expectTopToGoOn(page, { to: 200 });
    await menuOf(page).getByRole("button", { name: place }).click();
    await expectTopToGoOn(page);
  }
  await goTo(page, "Today");
  await rowOf(page, "Pay the plumber").click();
  await expect(titleOf(page, "Pay the plumber")).toBeVisible();
  await expectTopToGoOn(page);

  await page.emulateMedia({ colorScheme: "dark" });
  await expectTopToGoOn(page);
  await page.goBack();
  await expect(titleOf(page, "Today")).toBeVisible();
  await expectTopToGoOn(page);

  await openWithoutCode(page);
  await expectTopToGoOn(page);
});

test("a place's paint goes on to the screen's edge on a phone that lets the page reach it", {
  tag: onlyPhone,
}, async ({ page }) => {
  await openNewApp(page);
  await expectTopToGoOn(page);

  const browser = await page.context().newCDPSession(page);
  await browser.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 47, bottom: 24 } });

  await expect.poll(() => topApartFromStatusBar(page)).toBeGreaterThan(10);
});

test("what opens over a page gives the phone's status bar its colour too, until it closes", {
  tag: onlyPhone,
}, async ({ page }) => {
  await openNewApp(page);
  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "Search" }).click();
  const search = page.getByRole("dialog", { name: "Search" });
  await expect(search.getByRole("textbox")).toBeFocused();
  await expectTopToGoOn(page);
  await search.getByRole("button", { name: "Close" }).click();
  await expect(search).toBeHidden();
  await expectTopToGoOn(page);

  await goTo(page, "Garden");
  await addPictures(page, "#7d9a63");
  await stopTyping(page);
  await picturesOn(page).click();
  await expect(openedPicture(page)).toBeFocused();
  await expectTopToGoOn(page);
  await page.keyboard.press("Escape");
  await expect(openedPicture(page)).toHaveCount(0);
  await expectTopToGoOn(page);
});

const scripts = (url: URL) => url.pathname.endsWith(".bundle");

async function openWithoutCode(page: Page) {
  await page.route(scripts, (route) => route.abort());
  await page.reload();
}

async function openWithCode(page: Page) {
  await page.unroute(scripts);
  await page.reload();
}

async function expectTopToGoOn(page: Page, { to }: { to?: number } = {}) {
  await expect.poll(() => topApartFromStatusBar(page, to)).toBeLessThan(6);
}

async function topApartFromStatusBar(page: Page, to = page.viewportSize()?.width ?? 0) {
  const clip = { x: 0, y: 0, width: to, height: 1 };
  const top = await page.screenshot({ clip, scale: "css" });
  return page.evaluate(furthestFromStatusBar, top.toString("base64"));
}

async function furthestFromStatusBar(topOfPage: string): Promise<number> {
  const wideEnoughToHideGrain = 30;
  const picture = new Image();
  picture.src = `data:image/png;base64,${topOfPage}`;
  await picture.decode();
  const canvas = new OffscreenCanvas(picture.width + 1, 1);
  const context = canvas.getContext("2d");
  const statusBar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!context || !statusBar) return Number.POSITIVE_INFINITY;
  context.fillStyle = statusBar.content;
  context.fillRect(picture.width, 0, 1, 1);
  context.drawImage(picture, 0, 0);
  const { data } = context.getImageData(0, 0, canvas.width, 1);
  const apart = [0, 1, 2].flatMap((channel) => {
    const row = Array.from(data).filter((_, index) => index % 4 === channel);
    const said = row.pop() ?? 0;
    const stretches = Math.floor(row.length / wideEnoughToHideGrain);
    return Array.from({ length: stretches }, (_, at) => {
      const start = at * wideEnoughToHideGrain;
      const stretch = row.slice(start, start + wideEnoughToHideGrain);
      return Math.abs(stretch.reduce((sum, value) => sum + value, 0) / stretch.length - said);
    });
  });
  return Math.max(...apart);
}

test("the new app's button signs in with Google and comes back to the new app", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.route("**/auth/google?*", (route) => route.abort());
  await page.goto("/");
  const signingIn = page.waitForRequest("**/auth/google?*");
  await page
    .getByRole("button", { name: "Sign in with Google" })
    .click({ timeout: bundleBuildTimeout });

  const { searchParams } = new URL((await signingIn).url());
  expect(searchParams.get("return")).toBe("/");
});

test("the new app says why signing in didn't work", async ({ page }, testInfo) => {
  await signIn(page, "someone@example.com");

  await expect(page.getByRole("alert")).toHaveText(
    "That Google account isn’t part of this household. Try another one.",
    { timeout: bundleBuildTimeout },
  );
  await saveScreenshot(page, testInfo, "new-app-another-account");
  await expect(page).toHaveURL("/");
});

test("the new app tries again when the backend couldn't be reached", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.route("**/foyer.session.v1.SessionService/*", (route) => route.abort());
  await signIn(page, member);
  const tryAgain = page.getByRole("button", { name: "Try again" });
  await expect(tryAgain).toBeVisible({ timeout: bundleBuildTimeout });

  await page.unroute("**/foyer.session.v1.SessionService/*");
  await tryAgain.click();

  await expect(titleOf(page, "Today")).toBeVisible();
});

test("the new app opens as whoever was signed in when the backend can't be reached", {
  tag: oneViewport,
}, async ({ page }) => {
  await signIn(page, member);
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

test("an address from before the household switched opens the page it names", {
  tag: oneViewport,
}, async ({ page }) => {
  await openNewApp(page);
  const id = await idOf(page, "Roast goose");
  for (const address of [`new/${id}`, `?open=${id}`, `spaces/${id}`]) {
    await openAddress(page, address);
    await expect(titleOf(page, "Roast goose")).toBeVisible();
    await expect(page).toHaveURL(`/${id}`);
  }
});

test("an address that names nothing opens Today and says so", {
  tag: oneViewport,
}, async ({ page }) => {
  await signIn(page, member);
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
  await soon.goto("/");
  await expect(titleOf(soon, "Order the goose")).toBeVisible();
  await soon.close();

  const later = await context.newPage();
  await later.clock.install({ time: Date.now() + 2 * 60 * 60 * 1000 });
  await later.goto("/");
  await expect(titleOf(later, "Today")).toBeVisible();
});
