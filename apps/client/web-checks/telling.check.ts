import { expect, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  menuOf,
  openApp,
  openMenu,
  type PageConnection,
  pageOf,
  rowOf,
  titleOf,
  untilNothingMoves,
} from "./app";
import { oneViewport } from "./browser";
import { saveScreenshot } from "./screenshot";

let connection: PageConnection;

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  connection = await openApp(page);
});

test("a message can be undone, and leaves on its own", { tag: oneViewport }, async ({ page }) => {
  await rowOf(page, "Order the goose").click();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  await untilNothingMoves(page);
  await page
    .getByRole("button", { name: "Add a line" })
    .or(page.getByRole("textbox", { name: "Title" }))
    .first()
    .click();
  await page.getByRole("button", { name: "Space: Christmas" }).click();
  await page.getByRole("radio", { name: "Kyoto trip" }).click();
  const message = page.getByRole("status");
  await expect(message).toContainText("“Order the goose” is in Kyoto trip, which only you see");
  await message.getByRole("button", { name: "Undo" }).click();
  await expect(message).toHaveText("", { timeout: 8000 });
  await expect(
    pageOf(page, "Order the goose").getByRole("button", { name: "Christmas" }).first(),
  ).toBeVisible();
});

test("ticking counts, and being offline says how many changes wait", async ({ page }, testInfo) => {
  await connection.goOffline();
  await page.getByRole("button", { name: "Tick Pay the plumber" }).click();
  await expect(page.getByRole("button", { name: "Untick Pay the plumber" })).toBeVisible();

  await page.getByRole("button", { name: "Offline", exact: true }).click();
  const card = page.getByRole("dialog", { name: "You’re offline" });
  await expect(card).toContainText("1 change is waiting on this");
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "offline");
  await card.getByRole("button", { name: "Try again" }).click();
  await expect(card.getByRole("button", { name: "Trying…" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
});

test("an item ticked on its page is ticked in its list, and counts no more in the menu", {
  tag: oneViewport,
}, async ({ page }) => {
  await openMenu(page);
  const today = menuOf(page).getByRole("button", { name: "Today" });
  await expect(today).toHaveText("Today7");
  await page.keyboard.press("Escape");

  await rowOf(page, "Order the goose").click();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  await untilNothingMoves(page);
  const goose = pageOf(page, "Order the goose");
  await goose.getByRole("button", { name: "Tick Order the goose" }).click();
  await expect(goose.getByRole("button", { name: "Untick Order the goose" })).toBeVisible();
  await page.goBack();
  const untick = page.getByRole("button", { name: "Untick Order the goose" });
  await expect(titleOf(page, "Today")).toBeVisible();
  await untilNothingMoves(page);
  await openMenu(page);
  await expect(today).toHaveText("Today6");

  await page.keyboard.press("Escape");
  await untick.click();
  await openMenu(page);
  await expect(today).toHaveText("Today7");
});

test("being back takes the Offline sign away", { tag: oneViewport }, async ({ page }) => {
  const sign = page.getByRole("button", { name: "Offline", exact: true });
  await expect(sign).toBeHidden();
  await connection.goOffline();
  await expect(sign).toBeVisible();
  await connection.comeBack();
  await expect(sign).toBeHidden();
});

test("the Offline sign shows as soon as the browser says it's offline", {
  tag: oneViewport,
}, async ({ page, context }) => {
  const sign = page.getByRole("button", { name: "Offline", exact: true });
  await expect(sign).toBeHidden();
  await context.setOffline(true);
  await expect(sign).toBeVisible({ timeout: 2000 });
  await context.setOffline(false);
  await expect(sign).toBeHidden();
});

test("leaving the app closes its connection, and coming back opens it without the Offline sign", {
  tag: oneViewport,
}, async ({ page }) => {
  const connectionIs = (state: string) =>
    expect
      .poll(() => page.evaluate(() => globalThis.foyerDocuments?.sync.state.connection), {
        timeout: 10_000,
        intervals: [100],
      })
      .toBe(state);
  const states = await page.evaluateHandle(() => {
    const sync = globalThis.foyerDocuments?.sync;
    const seen: (string | undefined)[] = [];
    sync?.subscribe(() => seen.push(sync.state.connection));
    return seen;
  });

  await setInSight(page, false);
  await connectionIs("opening");
  await setInSight(page, true);
  await connectionIs("open");

  expect(await states.jsonValue()).not.toContain("lost");
  await expect(page.getByRole("button", { name: "Offline", exact: true })).toBeHidden();
});

async function setInSight(page: Page, inSight: boolean) {
  await page.evaluate(
    (visibilityState) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: visibilityState,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    },
    inSight ? "visible" : "hidden",
  );
}
