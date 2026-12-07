import { type Browser, expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { closeAllCards, showAllCards, titleHandle } from "./moving";
import { saveScreenshot } from "./screenshot";
import { housemate, member, signIn } from "./sign-in";
import { notSavedYet, offline, saved, upToDate } from "./sync-status";
import { bundleBuildTimeout, openApp, openSpace, openSpaceOfItsOwn, taskRow } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

const timeToConnectAgain = 40_000;

async function connectionToTheHousehold(page: Page) {
  let online = true;
  let connection: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/sync$/, (socket) => {
    if (!online) return socket.close();
    socket.connectToServer();
    connection = socket;
  });
  return {
    async goOffline() {
      online = false;
      await connection?.close();
      await offline(page);
    },
    comeBack() {
      online = true;
    },
  };
}

async function addTaskOffline(page: Page): Promise<string> {
  const title = `Added offline ${Date.now()}`;
  await page.getByRole("textbox", { name: "New task", exact: true }).fill(title);
  await page.getByRole("button", { name: "Add task" }).click();
  await notSavedYet(page);
  return title;
}

async function sameMemberInAnotherBrowser(browser: Browser, name: string): Promise<Page> {
  const context = await browser.newContext(test.info().project.use);
  const page = await context.newPage();
  await openApp(page);
  await openSpace(page, name);
  return page;
}

test(
  "sends a change made offline once the page is reloaded and connects again",
  { tag: oneViewport },
  async ({ page, browser }, testInfo) => {
    const connection = await connectionToTheHousehold(page);
    const space = await openSpaceOfItsOwn(page);
    await connection.goOffline();
    const title = await addTaskOffline(page);

    await page.reload();

    await expect(titleHandle(page)).toBeVisible({ timeout: bundleBuildTimeout });
    await showAllCards(page);
    await expect(page.getByText(/^Offline.* · \d+ not saved yet$/)).toBeVisible();
    await saveScreenshot(page, testInfo, "unsent-after-reload");
    await closeAllCards(page);
    connection.comeBack();
    await upToDate(page, timeToConnectAgain);
    await saved(page);
    const other = await sameMemberInAnotherBrowser(browser, space);
    await expectOnAnotherDevice(taskRow(other, title)).toBeVisible();
    await other.context().close();
  },
);

test("never sends a member's unsent changes for another member signed in on the same browser", {
  tag: oneViewport,
}, async ({ page, context, browser }) => {
  const connection = await connectionToTheHousehold(page);
  const space = await openSpaceOfItsOwn(page);
  await connection.goOffline();
  const title = await addTaskOffline(page);
  await page.close();

  const shared = await context.newPage();
  await signIn(shared, housemate);
  await upToDate(shared);
  await saved(shared);
  await expect(shared.getByText(/^Couldn't save/)).toBeHidden();

  await signIn(shared, member);
  await upToDate(shared);
  await saved(shared);
  const other = await sameMemberInAnotherBrowser(browser, space);
  await expectOnAnotherDevice(taskRow(other, title)).toBeVisible();
  await other.context().close();
});

test(
  "reloads a tab left open as one member once another signs in on the same browser, without sending its changes",
  { tag: oneViewport },
  async ({ page, context, browser }, testInfo) => {
    const connection = await connectionToTheHousehold(page);
    const space = await openSpaceOfItsOwn(page);
    await connection.goOffline();
    const title = await addTaskOffline(page);

    const shared = await context.newPage();
    await signIn(shared, housemate);
    await upToDate(shared);
    const reloaded = page.waitForEvent("load", { timeout: timeToConnectAgain });
    connection.comeBack();

    await reloaded;
    await upToDate(page);
    await showAllCards(page);
    await page.getByRole("button", { name: "Account" }).click();
    await expect(page.getByText("Signed in as housemate")).toBeVisible();
    await saved(page);
    await expect(page.getByText(/^Couldn't save/)).toBeHidden();
    await saveScreenshot(page, testInfo, "reloaded-as-another-member");
    const other = await sameMemberInAnotherBrowser(browser, space);
    await expect(taskRow(other, title)).toBeHidden();

    await signIn(shared, member);
    await upToDate(shared);
    await saved(shared);
    await expectOnAnotherDevice(taskRow(other, title)).toBeVisible();
    await other.context().close();
  },
);

test("keeps nothing once the household has saved the changes", { tag: oneViewport }, async ({
  page,
}) => {
  const connection = await connectionToTheHousehold(page);
  await openSpaceOfItsOwn(page);
  await connection.goOffline();

  await page.reload();

  await offline(page, bundleBuildTimeout);
  await saved(page);
});

test(
  "asks before signing out with unsent changes, and forgets them once signed out",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const connection = await connectionToTheHousehold(page);
    const space = await openSpaceOfItsOwn(page);
    await connection.goOffline();
    const title = await addTaskOffline(page);

    await showAllCards(page);
    await page.getByRole("button", { name: "Account" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(
      page.getByText("1 change isn't saved yet. Signing out now loses it.", { exact: true }),
    ).toBeVisible();
    for (const answer of ["Stay signed in", "Sign out anyway"])
      await expect(page.getByRole("button", { name: answer })).toBeInViewport({ ratio: 1 });
    await saveScreenshot(page, testInfo, "sign-out-with-unsent-changes");
    await page.getByRole("button", { name: "Stay signed in" }).click();
    await expect(page.getByText(/^Signed in as /)).toBeVisible();
    await notSavedYet(page);

    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("button", { name: "Sign out anyway" }).click();
    await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
    connection.comeBack();
    await openApp(page);

    await saved(page);
    await openSpace(page, space);
    await expect(taskRow(page, title)).toBeHidden();
  },
);
