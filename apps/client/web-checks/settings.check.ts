import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  goTo,
  menuOf,
  openApp,
  openMenu,
  reopenWithTextOf,
  titleOf,
  untilNothingMoves,
  wayBackFrom,
} from "./app";
import { oneViewport, onlyPhone } from "./browser";
import { dayFromNow } from "./days";
import { apartFrom, stillTopOf, untilPainted, visible } from "./painted";
import { saveScreenshot } from "./screenshot";
import { housemate, member, signIn } from "./sign-in";
import { openCalendar, pointAt } from "./week";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

async function answerNearLimits(page: Page): Promise<() => number> {
  let asked = 0;
  await page.route("**/foyer.documents.v1.UsageService/GetUsage", (route) => {
    asked += 1;
    const nextMidnight = new Date();
    nextMidnight.setUTCHours(24, 0, 0, 0);
    return route.fulfill({
      json: {
        requests: { used: "92400", limit: "100000" },
        saves: { used: "9400", limit: "100000" },
        reads: { used: "640000", limit: "5000000" },
        storage: { used: "1540000000", limit: "5000000000" },
        pictures: { used: "1260000000", limit: "1500000000" },
        liveUpdates: { used: "6900", limit: "33333" },
        connections: { used: "640", limit: "5000" },
        picturesRead: { used: "12", limit: "200" },
        searchByMeaning: { used: "10000", limit: "10000" },
        readAt: new Date().toISOString(),
        limitsLiftAt: nextMidnight.toISOString(),
      },
    });
  });
  return () => asked;
}

const signInButton = (page: Page) => page.getByRole("button", { name: "Sign in with Google" });

test("Settings says who is in the household, and its own pages open from their rows", async ({
  page,
  browser,
}, testInfo) => {
  const other = await browser.newPage();
  await signIn(other, housemate);
  await expect(titleOf(other, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  await openApp(page);
  await goTo(page, "Settings");
  const people = page.getByRole("list", { name: "The household" }).getByRole("listitem");
  await expect(people).toHaveCount(2);
  await expect(people.first()).toContainText("You");
  await saveScreenshot(page, testInfo, "settings");

  await page.getByRole("link", { name: "Paint" }).click();
  await expect(titleOf(page, "Paint")).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "paint");
  await page.goBack();
  await expect(titleOf(page, "Settings")).toBeVisible();
  await page.getByRole("link", { name: "All limits" }).click();
  await expect(titleOf(page, "All limits")).toBeVisible();
  await expect(page.getByText(/^[\d,]+ of 33,333$/)).toBeVisible();
  await expect(page.getByRole("meter", { name: "Pictures", exact: true })).toContainText(
    "0 KB of 1.5 GB",
  );
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "limits");
});

test("near a daily limit and the pictures' own, the bars turn red, and the gear in the menu says so", async ({
  page,
}, testInfo) => {
  await openApp(page);
  const asked = await answerNearLimits(page);
  await page.reload();
  await expect(titleOf(page, "Today")).toBeVisible();
  await openMenu(page);
  const gear = menuOf(page).getByRole("button", { name: /^Settings.*close to today’s limit/ });
  await expect(gear).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "menu-near-limit");

  await gear.click();
  await expect(page.getByText("92%")).toBeVisible();
  await expect(page.getByText(/^Close to today’s limit\./)).toBeVisible();
  await expect(page.getByRole("meter", { name: "Storage" })).toContainText("84%");
  await expect(page.getByText(/^The storage for pictures is nearly full\./)).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "settings-near-limit");

  await page.getByRole("link", { name: "All limits" }).click();
  await expect(page.getByText("92,400 of 100,000")).toBeVisible();
  await expect(page.getByText("12 of 200 pictures")).toBeVisible();
  await expect(page.getByText("10,000 of 10,000 in the last 24 hours")).toBeVisible();
  await expect(page.getByText(/Search finds only words until room comes back\.$/)).toBeVisible();
  await expect(page.getByText("1.3 GB of 1.5 GB")).toBeVisible();
  await expect(page.getByText(/^Read at \d+:\d\d, a few minutes behind\./)).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "limits-near-limit");
  expect(asked()).toBe(1);
});

test(
  "in the largest text, how much Search used can be read whole on a phone",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await openApp(page);
    await answerNearLimits(page);
    await goTo(page, "Settings");
    await page.getByRole("link", { name: "All limits" }).click();
    await reopenWithTextOf(page, 32, "All limits");
    const search = page.getByRole("meter", { name: "Search" });
    await search.scrollIntoViewIfNeeded();
    for (const words of ["Search", "10,000 of 10,000 in the last 24 hours"]) {
      await expect(search.getByText(words)).toBeInViewport({ ratio: 1 });
    }
    await saveScreenshot(page, testInfo, "limits-largest-text");
  },
);

test("light or dark is kept on the device, whatever the device is", async ({ page }, testInfo) => {
  const dark = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  await openApp(page);
  await goTo(page, "Settings");
  await page.getByRole("group", { name: "Look" }).getByRole("button", { name: "Dark" }).click();
  await expect.poll(dark).toBe("dark");
  await saveScreenshot(page, testInfo, "settings-dark");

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
  await openApp(page);
  const other = await browser.newPage();
  await signIn(other, housemate);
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
  await saveScreenshot(page, testInfo, "paint-richer");
  await expect(strength).toHaveValue("0.8");

  await page.mouse.move(x + width - 1, y + height / 2);
  const shown = await stillTopOf(page);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 5 });
  await expect.poll(() => apartFrom(page, shown)).toBeGreaterThan(visible);
  await page.mouse.move(x + width - 1, y + height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => apartFrom(page, shown)).toBeLessThan(visible);
  await page.getByRole("button", { name: "Shuffle" }).click();
  await expect.poll(() => apartFrom(page, shown)).toBeGreaterThan(visible);
});

test("a slider put back where it was goes on following the household's paint", {
  tag: oneViewport,
}, async ({ page, browser }) => {
  await openApp(page);
  const other = await browser.newPage();
  await signIn(other, housemate);
  await expect(titleOf(other, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  for (const each of [page, other]) {
    await goTo(each, "Settings");
    await each.getByRole("link", { name: "Paint" }).click();
    await expect(titleOf(each, "Paint")).toBeVisible();
  }
  await untilNothingMoves(page);
  const slider = page.getByRole("slider", { name: "Blooms" });
  const { x, y, width, height } = await boxOf(slider);
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width - 1, y + height / 2, { steps: 5 });
  await expect(slider).toHaveValue("1");
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 5 });
  await expect(slider).toHaveValue("0.5");
  await page.mouse.up();

  await other.getByRole("slider", { name: "Blooms" }).press("Home");
  await expect(slider).toHaveValue("0");
});

test(
  "grain, rims and blooms change the paint for everyone, and are kept",
  {
    tag: oneViewport,
  },
  async ({ page, browser }, testInfo) => {
    await openApp(page);
    const other = await browser.newPage();
    await signIn(other, housemate);
    await expect(titleOf(other, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
    await goTo(page, "Settings");
    await page.getByRole("link", { name: "Paint" }).click();
    await expect(titleOf(page, "Paint")).toBeVisible();
    for (const name of ["Grain", "Rims", "Blooms"]) {
      const slider = page.getByRole("slider", { name });
      await expect(slider).toHaveValue("0.5");
      await stillTopOf(other);
      const before = await paintOf(other);
      await slider.press("End");
      await expect(slider).toHaveValue("1");
      await expect.poll(() => paintOf(other)).not.toBe(before);
    }
    await stillTopOf(page);
    await saveScreenshot(page, testInfo, "paint-grainy");

    await page.reload();
    await expect(page.getByRole("slider", { name: "Blooms" })).toHaveValue("1");
    await expect(page.getByRole("slider", { name: "Grain" })).toHaveValue("1");
  },
);

test("signing out is at once, and forgets where someone was", {
  tag: oneViewport,
}, async ({ page }) => {
  await openApp(page);
  await goTo(page, "Settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(signInButton(page)).toBeVisible();

  await page.reload();
  await expect(signInButton(page)).toBeVisible({ timeout: bundleBuildTimeout });
  await signIn(page, member);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
});

test("signing out asks first when changes wait, and works without a connection", async ({
  page,
}, testInfo) => {
  const connection = await openApp(page);
  await goTo(page, "Settings");
  await page.getByRole("link", { name: "Paint" }).click();
  await untilNothingMoves(page);
  await connection.goOffline();
  await page.getByRole("button", { name: "Shuffle" }).click();
  await page.goBack();
  await page.getByRole("button", { name: "Sign out" }).click();
  const question = page.getByRole("alertdialog", { name: "Sign out?" });
  await expect(question).toContainText("1 change isn’t sent yet. Signing out loses it.");
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "question");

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
  await connection.letThrough();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  expect((await ended).ok()).toBe(true);
  await page.reload();
  await expect(signInButton(page)).toBeVisible({ timeout: bundleBuildTimeout });
});

test("a sign-in that runs out comes back to where someone was", {
  tag: oneViewport,
}, async ({ page }) => {
  await openApp(page);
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
  await expect(wayBackFrom(page, "Paint", "Settings")).toBeVisible();
});

test("a household that has nothing yet says what goes in each place", async ({
  page,
}, testInfo) => {
  await signIn(page, member);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  const goesHere = {
    Today: "Nothing for today. What you add here waits in your Inbox, dated today.",
    Inbox: "All sorted. Whatever you add without a space lands here.",
  };
  for (const [place, words] of Object.entries(goesHere)) {
    await goTo(page, place);
    await expect(page.getByText(words)).toBeVisible();
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, `empty-${place.toLowerCase()}`);
  }
});

test("an Inbox where all that's left is done says it's all sorted", { tag: oneViewport }, async ({
  page,
}) => {
  await signIn(page, member);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  await goTo(page, "Inbox");
  await page.getByRole("button", { name: "Write at the end" }).click();
  await page.keyboard.type("Post the parcel");
  await page.keyboard.press("Escape");
  const allSorted = page.getByText(/^All sorted/);
  await expect(allSorted).toBeHidden();
  await page.getByRole("button", { name: "Tick Post the parcel" }).click();

  const line = page.getByRole("button", { name: "1 done, hidden · Show" });
  await expect(line).toBeVisible({ timeout: 10_000 });
  await expect(allSorted).toBeVisible();

  await line.click();
  await expect(page.getByRole("button", { name: "Untick Post the parcel" })).toBeVisible();
  await expect(allSorted).toBeHidden();
});

test(
  "an Inbox where something made on the calendar waits isn't all sorted until that is",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    await signIn(page, member);
    await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
    await openCalendar(page);
    const { x, y } = await pointAt(page, dayFromNow(0), 10);
    await page.mouse.click(x, y);
    await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
    await page.keyboard.type("Dentist");
    await page.keyboard.press("Enter");

    await goTo(page, "Inbox");
    const allSorted = page.getByText(/^All sorted/);
    await expect(page.getByRole("button", { name: "Sort it" })).toBeVisible();
    await expect(allSorted).toBeHidden();
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "inbox-with-an-event");

    await page.getByRole("button", { name: "Write at the end" }).click();
    await page.keyboard.type("Post the parcel");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Tick Post the parcel" }).click();
    await expect(page.getByRole("button", { name: "1 done, hidden · Show" })).toBeVisible({
      timeout: 10_000,
    });
    await expect(allSorted).toBeHidden();

    await page.getByRole("button", { name: "Sort it" }).click();
    const bar = page.getByRole("toolbar", { name: "Sort this line" });
    await bar.getByRole("button", { name: "Delete" }).click();
    await expect(allSorted).toBeVisible();
  },
);

async function paintOf(page: Page) {
  await untilPainted(page);
  return page.evaluate(() =>
    [...document.querySelectorAll("canvas")].map((canvas) => canvas.toDataURL()).join(),
  );
}

async function boxOf(shown: Locator) {
  const box = await shown.boundingBox();
  if (!box) throw new Error("Not shown");
  return box;
}

test("a Shortcut's key is made, copied and shown once, adds tasks, and is replaced and removed", async ({
  page,
}, testInfo) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page, member);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  await goTo(page, "Settings");
  await page.getByRole("link", { name: "Shortcut" }).click();
  await expect(titleOf(page, "Shortcut")).toBeVisible();
  await expect(page.getByRole("button", { name: "Make a key" })).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "shortcut");
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  const answerTo = async (address: string, key: string) => {
    const headers = { Authorization: `Bearer ${key}` };
    return (await page.request.post(address, { headers, data: { title: "Buy milk" } })).status();
  };

  await page.getByRole("button", { name: "Copy address" }).click();
  await expect(page.getByRole("status")).toHaveText("The address is copied");
  const address = await copied();
  await page.getByRole("button", { name: "Make a key" }).click();
  await page.getByRole("button", { name: "Copy key" }).click();
  await expect(page.getByRole("status")).toHaveText("The key is copied");
  const first = await copied();
  await expect(page.getByRole("group", { name: "Key" })).toHaveText(first);
  await saveScreenshot(page, testInfo, "shortcut-new-key");
  expect(await answerTo(address, first)).toBe(200);

  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Its key was made today, and not used yet.")).toBeVisible();
  await expect(page.getByText(first)).toBeHidden();
  await page.reload();
  await expect(page.getByText("Its key was made today, and last used today.")).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "shortcut-key");

  await page.getByRole("button", { name: "Replace key" }).click();
  await expect(page.getByRole("alertdialog", { name: "Replace the key?" })).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "shortcut-replacing");
  await page.getByRole("button", { name: "Replace it" }).click();
  const second = (await page.getByRole("group", { name: "Key" }).textContent()) ?? "";
  expect(await answerTo(address, first)).toBe(401);
  expect(await answerTo(address, second)).toBe(200);

  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Remove key" }).click();
  await page.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByRole("button", { name: "Make a key" })).toBeVisible();
  expect(await answerTo(address, second)).toBe(401);
});

test("a Shortcut's key that can't be read, made or copied says so, and can be tried again", {
  tag: oneViewport,
}, async ({ page }) => {
  const calls = "**/foyer.capture.v1.CaptureService/*";
  const problem = page.getByRole("alert");
  await signIn(page, member);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  await goTo(page, "Settings");
  await page.route(calls, (route) => route.abort());
  await page.getByRole("link", { name: "Shortcut" }).click();
  await expect(problem).toContainText("Foyer couldn’t read your key");
  await page.unroute(calls);
  await page.getByRole("button", { name: "Try again" }).click();

  const make = page.getByRole("button", { name: "Make a key" });
  await expect(make).toBeVisible();
  await page.route(calls, (route) => route.abort());
  await make.click();
  await expect(problem).toHaveText("Making a key didn’t work. Try again.");
  await page.unroute(calls);
  await make.click();
  await expect(page.getByRole("group", { name: "Key" })).toBeVisible();
  await expect(problem).toBeHidden();

  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("Not allowed"));
  });
  await page.getByRole("button", { name: "Copy key" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Copying didn’t work. Select the key and copy it yourself",
  );
});
