import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "../browser";
import { saveScreenshot } from "../screenshot";
import {
  bundleBuildTimeout,
  goTo,
  menuOf,
  openMenu,
  openNewApp,
  type PageConnection,
  rowOf,
  titleOf,
  untilNothingMoves,
} from "./new-app";

let connection: PageConnection;

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  connection = await openNewApp(page);
});

async function openSearch(page: Page) {
  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "Search" }).click();
  const search = page.getByRole("dialog", { name: "Search" });
  await expect(search.getByRole("textbox")).toBeFocused();
  return search;
}

test("search shows what was opened lately, says when it finds nothing, and closes", {
  tag: oneViewport,
}, async ({ page }) => {
  await rowOf(page, "Order the goose").click();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  await page.goBack();
  await expect(titleOf(page, "Today")).toBeVisible();
  const search = await openSearch(page);
  await expect(search).toContainText("Opened lately");
  await expect(search.getByRole("link", { name: "Order the goose" })).toBeVisible();

  await search.getByRole("textbox").fill("no such words");
  await expect(search).toContainText("Nothing has those words.");
  await expect(search.getByRole("link")).toHaveCount(0);

  await search.getByRole("button", { name: "Close" }).click();
  await expect(search).toBeHidden();
  await expect(titleOf(page, "Today")).toBeVisible();
});

test("search finds a page where it lives, which the keyboard can pick", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Search" });
  await page.keyboard.type("goose");
  await expect(search.getByRole("textbox")).toHaveValue("goose");
  await expect(search.getByRole("link").first()).toContainText("goose");
  const title = "Order the goose";
  await expect(search.getByRole("link").nth(1)).toContainText(title);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(search).toBeHidden();
  await expect(titleOf(page, title)).toBeVisible();
  await page.goBack();
  await expect(titleOf(page, title)).toHaveCount(0);
});

test("a match far down a long page opens the page there, and the page stays as it is", async ({
  page,
}, testInfo) => {
  await page.evaluate(() => {
    const sync = globalThis.foyerDocuments?.sync;
    const garden = [...(sync?.state.rows.item.values() ?? [])].find((it) => it.title === "Garden");
    for (let index = 0; index < 50; index++) {
      const number = String(index).padStart(4, "0");
      const value = {
        lineId: `01900000-0000-7000-8000-00000000${number}`,
        parentId: garden?.id,
        position: `z${number}z`,
        kind: 1,
        text: index === 44 ? "The gardener’s number is on the shed door" : `Seed number ${index}`,
        budgetKind: 0,
      };
      sync?.make({ case: "lineCreate", value } as never);
    }
  });
  const search = await openSearch(page);
  await page.keyboard.type("shed door");
  await search.getByRole("link", { name: "Garden" }).click();
  await expect(titleOf(page, "Garden")).toBeAttached();
  await expect(
    page.getByText("The gardener’s number is on the shed door").first(),
  ).toBeInViewport();
  await saveScreenshot(page, testInfo, "new-app-found-line");
  expect(await staysOnPage(page, "The gardener’s number is on the shed door", 3500)).toBe(true);
});

test(
  "without a connection, search says where it looks, and still adds to the Inbox",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    await connection.goOffline();
    const search = await openSearch(page);
    await expect(search).toContainText("You’re offline, so this searches what’s on this device.");
    await page.keyboard.type("passport");
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "new-app-search-offline");
    await search.getByRole("button", { name: "Add “passport” to your Inbox" }).click();
    await expect(search).toBeHidden();
    await expect(page.getByRole("status")).toContainText("“Passport” is in your Inbox");
    await goTo(page, "Inbox");
    await expect(rowOf(page, "Passport")).toBeAttached();
  },
);

function staysOnPage(page: Page, words: string, during: number): Promise<boolean> {
  return page.evaluate(
    ([words, during]) =>
      new Promise<boolean>((resolve) => {
        const until = performance.now() + during;
        const look = () => {
          const isThere = (document.body.textContent ?? "").includes(words);
          if (!isThere || performance.now() > until) resolve(isThere);
          else requestAnimationFrame(look);
        };
        look();
      }),
    [words, during] as const,
  );
}
