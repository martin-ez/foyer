import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { cardsCameIn, openCard, openCardAmongTheCards } from "./moving";
import { saveScreenshot } from "./screenshot";
import { notSavedYet, offline, upToDate } from "./sync-status";
import {
  bundleBuildTimeout,
  openApp,
  openSpaceOfItsOwn,
  pageTitle,
  sameMemberOnAnotherDevice,
  stickerOf,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

const thrownOnPurpose = "A check asked the open view to throw.";

async function throwInOpenView(page: Page) {
  await page.evaluate(() => {
    const throwInOpenView = window.foyerTest?.throwInOpenView;
    if (!throwInOpenView) throw new Error("The app has no hook to make the open view throw");
    throwInOpenView();
  });
  await expect(page.getByText("This view couldn't be shown.")).toBeVisible();
  await closeDevelopmentBuildsErrorToast(page);
}

async function closeDevelopmentBuildsErrorToast(page: Page) {
  const toast = page.getByRole("button", { name: thrownOnPurpose });
  await toast.getByRole("button").press("Enter");
  await expect(toast).toBeHidden();
}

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

test(
  "keeps the way to the cards and sends unsaved changes when the open view fails",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    const connection = await connectionToTheHousehold(page);
    const space = await openSpaceOfItsOwn(page);
    await connection.goOffline();
    const title = `Added just before the view failed ${Date.now()}`;
    await page.getByRole("textbox", { name: "New task", exact: true }).fill(title);
    await page.getByRole("button", { name: "Add task" }).click();
    await notSavedYet(page);

    await throwInOpenView(page);

    await expect(page.getByRole("button", { name: "All the cards" })).toBeVisible();
    await notSavedYet(page);
    expect(errors.join("\n")).toContain(thrownOnPurpose);
    await saveScreenshot(page, testInfo, "view-failed");

    await page.getByRole("button", { name: "Reload" }).click();
    await expect(page.getByText("Foyer reloads once your changes are saved.")).toBeVisible();

    const reloaded = page.waitForEvent("load", { timeout: 40_000 });
    connection.comeBack();
    await reloaded;
    await upToDate(page);
    await expect(pageTitle(page)).toHaveText(new RegExp(`^${space}, page \\d+$`));
    const other = await sameMemberOnAnotherDevice(page, space);
    await expectOnAnotherDevice(stickerOf(other, title)).toBeVisible();
  },
);

test("opens a view again after it failed, when another card is opened", {
  tag: oneViewport,
}, async ({ page }) => {
  await openApp(page);
  await openCard(page, "Calendar");

  await throwInOpenView(page);
  await page.getByRole("button", { name: "All the cards" }).click();
  await cardsCameIn(page);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByText("This view couldn't be shown.")).toBeVisible();
  await page.getByRole("button", { name: "All the cards" }).click();
  await cardsCameIn(page);
  await openCardAmongTheCards(page, "Inbox");

  await expect(page.getByText("This view couldn't be shown.")).toBeHidden();
  await expect(pageTitle(page)).toHaveText(/^Inbox, page \d+$/);
  await openCard(page, "Calendar");
  await expect(page.getByRole("button", { name: "Next day" })).toBeVisible();
});

test("reloads at once when the open view fails with nothing unsaved", { tag: oneViewport }, async ({
  page,
}) => {
  await openApp(page);
  await openCard(page, "Inbox");
  await throwInOpenView(page);

  const reloaded = page.waitForEvent("load");
  await page.getByRole("button", { name: "Reload" }).click();
  await reloaded;

  await expect(pageTitle(page)).toHaveText(/^Inbox, page \d+$/, { timeout: bundleBuildTimeout });
  await expect(page.getByText("This view couldn't be shown.")).toBeHidden();
});
