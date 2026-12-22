import { newAppAddress } from "@foyer/shared/documents";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { oneViewport } from "../browser";
import { saveScreenshot } from "../screenshot";
import { housemate, member, signIn } from "../sign-in";
import { bundleBuildTimeout, goTo, openNewApp, titleOf, untilNothingMoves } from "./new-app";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

const signInButton = (page: Page) => page.getByRole("button", { name: "Sign in with Google" });

test("Settings says who is in the household, and its own pages open from their rows", async ({
  page,
  browser,
}, testInfo) => {
  const other = await browser.newPage();
  await signIn(other, housemate, newAppAddress);
  await expect(titleOf(other, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  await openNewApp(page);
  await goTo(page, "Settings");
  const people = page.getByRole("list", { name: "The household" }).getByRole("listitem");
  await expect(people).toHaveCount(2);
  await expect(people.first()).toContainText("You");
  await saveScreenshot(page, testInfo, "new-app-settings");

  await page.getByRole("link", { name: "Paint" }).click();
  await expect(titleOf(page, "Paint")).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-paint");
  await page.goBack();
  await expect(titleOf(page, "Settings")).toBeVisible();
  await page.getByRole("link", { name: "All limits" }).click();
  await expect(titleOf(page, "All limits")).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-limits");
});

test("light or dark is kept on the device, whatever the device is", async ({ page }, testInfo) => {
  const dark = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  await openNewApp(page);
  await goTo(page, "Settings");
  await page.getByRole("group", { name: "Look" }).getByRole("button", { name: "Dark" }).click();
  await expect.poll(dark).toBe("dark");
  await saveScreenshot(page, testInfo, "new-app-settings-dark");

  await page.reload();
  await expect(titleOf(page, "Settings")).toBeVisible();
  await expect.poll(dark).toBe("dark");
  await page.getByRole("button", { name: /^Like this/ }).click();
  await expect.poll(dark).toBe("light");
});

test("paint follows a slider, and changes for everyone once it's let go", async ({
  page,
  browser,
}, testInfo) => {
  await openNewApp(page);
  const other = await browser.newPage();
  await signIn(other, housemate, newAppAddress);
  await expect(titleOf(other, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  const before = await paintOf(other);

  await goTo(page, "Settings");
  await page.getByRole("link", { name: "Paint" }).click();
  await untilNothingMoves(page);
  const own = await paintOf(page);
  const strength = page.getByRole("slider", { name: "Strength" });
  const { x, y, width, height } = await boxOf(strength);
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width - 1, y + height / 2, { steps: 5 });
  await expect(strength).toHaveValue("0.8");
  await expect.poll(() => paintOf(page)).not.toBe(own);
  expect(await paintOf(other)).toBe(before);
  await page.mouse.up();
  await expect.poll(() => paintOf(other)).not.toBe(before);
  const richer = await paintOf(other);
  await page.getByRole("button", { name: "Shuffle" }).click();
  await expect.poll(() => paintOf(other)).not.toBe(richer);
  const shuffled = await paintOf(other);
  const edges = page.getByRole("slider", { name: "Edges" });
  await edges.press("Home");
  await expect(edges).toHaveValue("0");
  await expect.poll(() => paintOf(other)).not.toBe(shuffled);
  await saveScreenshot(page, testInfo, "new-app-paint-richer");
  await expect(strength).toHaveValue("0.8");
});

test("signing out is at once, and forgets where someone was", {
  tag: oneViewport,
}, async ({ page }) => {
  await openNewApp(page);
  await goTo(page, "Settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(signInButton(page)).toBeVisible();

  await page.reload();
  await expect(signInButton(page)).toBeVisible({ timeout: bundleBuildTimeout });
  await signIn(page, member, newAppAddress);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
});

test("signing out asks first when changes wait, and works without a connection", async ({
  page,
}, testInfo) => {
  let online = true;
  const drops: (() => Promise<void>)[] = [];
  const calls = "**/foyer.*/*";
  await page.routeWebSocket(/\/new\/sync/, (socket) => {
    if (!online) return socket.close();
    socket.connectToServer();
    drops.push(() => socket.close());
  });
  await openNewApp(page);
  await goTo(page, "Settings");
  await page.getByRole("link", { name: "Paint" }).click();
  await untilNothingMoves(page);
  online = false;
  await page.route(calls, (route) => route.abort());
  for (const drop of drops) await drop();
  await page.getByRole("button", { name: "Shuffle" }).click();
  await page.goBack();
  await page.getByRole("button", { name: "Sign out" }).click();
  const question = page.getByRole("alertdialog", { name: "Sign out?" });
  await expect(question).toContainText("1 change isn’t sent yet. Signing out loses it.");
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-question");

  await page.goBack();
  await expect(question).toBeHidden();
  await expect(titleOf(page, "Settings")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await question.getByRole("button", { name: "Stay signed in" }).click();
  await expect(question).toBeHidden();
  await expect(titleOf(page, "Settings")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await question.getByRole("button", { name: "Sign out anyway" }).click();
  await expect(signInButton(page)).toBeVisible();

  await page.reload();
  await expect(signInButton(page)).toBeVisible({ timeout: bundleBuildTimeout });
  const ended = page.waitForResponse(/SessionService\/SignOut$/);
  await page.unroute(calls);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  expect((await ended).ok()).toBe(true);
  await page.reload();
  await expect(signInButton(page)).toBeVisible({ timeout: bundleBuildTimeout });
});

test("a sign-in that runs out comes back to where someone was", {
  tag: oneViewport,
}, async ({ page }) => {
  await openNewApp(page);
  await goTo(page, "Settings");
  await page.getByRole("link", { name: "Paint" }).click();
  await expect(titleOf(page, "Paint")).toBeVisible();
  await page.request.post("/foyer.session.v1.SessionService/SignOut", { data: {} });
  await expect(signInButton(page)).toBeVisible();

  await page.route("**/auth/google?*", (route) => route.abort());
  const signingIn = page.waitForRequest("**/auth/google?*");
  await signInButton(page).click();
  const { searchParams } = new URL((await signingIn).url());
  await signIn(page, member, searchParams.get("return") ?? "");

  await expect(titleOf(page, "Paint")).toBeVisible({ timeout: bundleBuildTimeout });
  await expect(page.getByRole("button", { name: "Back to Settings" }).first()).toBeVisible();
});

test("a household that has nothing yet says what goes in each place", async ({
  page,
}, testInfo) => {
  await openNewApp(page);
  await goTo(page, "Home");
  await page.getByRole("link", { name: "Things to try" }).click();
  await page.getByRole("button", { name: "Start with nothing" }).click();
  const goesHere = {
    Today: "Nothing for today. What you add here waits in your Inbox, dated today.",
    Inbox: "All sorted. Whatever you add without a space lands here.",
    Budget: "No plan yet. What comes in and what goes out each month goes here.",
  };
  for (const [place, words] of Object.entries(goesHere)) {
    if (place === "Today") await page.goBack();
    await goTo(page, place);
    await expect(page.getByText(words)).toBeVisible();
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, `new-app-empty-${place.toLowerCase()}`);
  }
});

async function paintOf(page: Page) {
  await page.waitForFunction(() => {
    const blank = document.createElement("canvas").toDataURL();
    const canvases = [...document.querySelectorAll("canvas")];
    return canvases.length > 0 && canvases.every((canvas) => canvas.toDataURL() !== blank);
  });
  return page.evaluate(() =>
    [...document.querySelectorAll("canvas")].map((canvas) => canvas.toDataURL()).join(),
  );
}

async function boxOf(shown: Locator) {
  const box = await shown.boundingBox();
  if (!box) throw new Error("Not shown");
  return box;
}
