import { expect, type Page, test } from "@playwright/test";
import { beside } from "../src/design/tokens";
import {
  bundleBuildTimeout,
  fingerOn,
  goTo,
  idOf,
  menuOf,
  middleOf,
  openApp,
  openMenu,
  type PageConnection,
  reopenWithTextOf,
  rowOf,
  stopTyping,
  titleOf,
  untilNothingMoves,
} from "./app";
import { oneViewport, onlyPhone, onlyWide } from "./browser";
import { addPictures, picturesOn } from "./photos";
import { saveScreenshot } from "./screenshot";
import { showTouchKeyboard } from "./touch-keyboard";

let connection: PageConnection;

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  connection = await openApp(page);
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
  await expect(search).toContainText("Nothing found.");
  await expect(search.getByRole("link")).toHaveCount(0);

  await search.getByRole("button", { name: "Close" }).click();
  await expect(search).toBeHidden();
  await expect(titleOf(page, "Today")).toBeVisible();
});

test(
  "search fills the room over a keyboard on a wide screen",
  { tag: onlyWide },
  async ({ page }, testInfo) => {
    const search = await openSearch(page);
    const keyboardHeight = 340;
    await showTouchKeyboard(page, keyboardHeight);
    const { height: window = 0 } = page.viewportSize() ?? {};
    const over = window - keyboardHeight;
    const heightOfCard = async () => (await search.boundingBox())?.height ?? 0;
    await expect.poll(heightOfCard, { intervals: [100] }).toBeLessThan(over);
    expect(await heightOfCard()).toBe(over - 2 * beside.edge);
    await saveScreenshot(page, testInfo, "search-over-keyboard");
  },
);

test(
  "a word too long for a phone's largest text ends in dots, and screen readers say all of it",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    const name = "Rindfleischetikettierungsüberwachungsaufgabenübertragungsgesetz";
    await reopenWithTextOf(page, 32, "Today");
    const search = await openSearch(page);
    await page.keyboard.type(name);
    await search.getByRole("button", { name: /^Add “/ }).click();
    await expect(search).toBeHidden();
    await openSearch(page);
    await page.keyboard.type(name.slice(0, 11));
    const found = search.getByRole("link");
    await expect(found.getByText(/^Rindfleisch.*…$/)).toBeVisible();
    await expect(found).toHaveAccessibleName(new RegExp(`^${name}[^…]*$`));
    await saveScreenshot(page, testInfo, "search-long-word-largest-text");
  },
);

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
  const seeds = Array.from({ length: 50 }, (_, index) => `Seed number ${index}`);
  await writeAtTheEndOfGarden(page, seeds.with(44, "The gardener’s number is on the shed door"));
  const search = await openSearch(page);
  await page.keyboard.type("shed door");
  await search.getByRole("link", { name: "Garden" }).click();
  await expect(titleOf(page, "Garden")).toBeAttached();
  await expect(
    page.getByText("The gardener’s number is on the shed door").first(),
  ).toBeInViewport();
  await saveScreenshot(page, testInfo, "found-line");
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
    await expect(search).toContainText("You’re offline. Only words on this device are searched.");
    await page.keyboard.type("passport");
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "search-offline");
    await search.getByRole("button", { name: "Add “passport” to your Inbox" }).click();
    await expect(search).toBeHidden();
    await expect(page.getByRole("status")).toContainText("“Passport” is in your Inbox");
    await goTo(page, "Inbox");
    await expect(rowOf(page, "Passport")).toBeAttached();
  },
);

test("a picture found by meaning joins what the words find, and opens its page there", async ({
  page,
}, testInfo) => {
  await writeAtTheEndOfGarden(
    page,
    Array.from({ length: 50 }, (_, index) => `Seed number ${index}`),
  );
  await goTo(page, "Garden");
  await addPictures(page, "#7d9a63");
  await page.keyboard.type("The bed by the wall");
  await stopTyping(page);
  const picture = await page.evaluate(() => {
    const lines = globalThis.foyerDocuments?.sync.state.rows.line.values() ?? [];
    return [...lines].find(({ picture }) => picture)?.id;
  });
  const garden = await idOf(page, "Garden");
  const letItAnswer = await holdAnswerOf(page, [{ itemId: garden, lineId: picture, picked: true }]);
  await goTo(page, "Today");

  const search = await openSearch(page);
  await page.keyboard.type("presents");
  const add = search.getByRole("button", { name: "Add “presents” to your Inbox" });
  await expect(search.getByRole("link")).toHaveCount(1);
  await expect(add).toBeHidden();
  await letItAnswer();
  await expect(add).toBeVisible();
  await expect(search.getByRole("link").nth(0)).toContainText("Wrap the small presents");
  await expect(search.getByRole("link").nth(1)).toContainText("The bed by the wall");
  await expect(search.getByRole("img", { name: "Picture" })).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "search-by-meaning");

  await search.getByRole("link", { name: "Garden" }).click();
  await expect(titleOf(page, "Garden")).toBeAttached();
  await expect(picturesOn(page).first()).toBeInViewport();
  await saveScreenshot(page, testInfo, "found-picture");
});

test("the best five show, then what adds to the Inbox, and the rest below it when asked for", {
  tag: oneViewport,
}, async ({ page }) => {
  const best = ["Order the goose", "Boiler service", "Electricity", "Carol rehearsal", "Garden"];
  const rest = ["Pay the plumber", "Dinner menu"];
  const ids = await Promise.all([...best, ...rest].map((name) => idOf(page, name)));
  const letItAnswer = await holdAnswerOf(
    page,
    ids.map((itemId) => ({ itemId })),
  );
  const search = await openSearch(page);
  await page.keyboard.type("zebra");
  await letItAnswer();
  const [add, more] = ["Add “zebra” to your Inbox", "More results"];
  const listed = async () => {
    const rows = search.getByRole("link").or(search.getByRole("button"));
    const texts = await rows.allTextContents();
    const named = (text: string) => [...best, ...rest, add, more].find((it) => text.includes(it));
    return texts.map(named).filter((name) => name !== undefined);
  };
  await expect.poll(listed).toEqual([...best, add, more]);

  await search.getByRole("button", { name: more }).click();
  await expect.poll(listed).toEqual([...best, add, ...rest]);
});

test("a finger opens what it's on, though what's found by meaning comes meanwhile", async ({
  page,
}) => {
  const goose = await idOf(page, "Order the goose");
  const letItAnswer = await holdAnswerOf(page, [{ itemId: goose, picked: true }]);
  const search = await openSearch(page);
  await page.keyboard.type("dinner");
  const asked = page.waitForRequest(searchCall);
  const menu = search.getByRole("link", { name: "Dinner menu" });
  await expect(menu).toBeVisible();
  await asked;
  const before = await search.getByRole("link").allTextContents();

  const finger = await fingerOn(page);
  const { x, y } = await middleOf(menu);
  await finger.down(x, y);
  await letItAnswer();
  await page.waitForTimeout(500);
  expect(await search.getByRole("link").allTextContents()).toEqual(before);
  await finger.up();
  await expect(search).toBeHidden();
  await expect(titleOf(page, "Dinner menu")).toBeVisible();
});

async function writeAtTheEndOfGarden(page: Page, texts: string[]) {
  await page.evaluate((texts) => {
    const sync = globalThis.foyerDocuments?.sync;
    const garden = [...(sync?.state.rows.item.values() ?? [])].find((it) => it.title === "Garden");
    for (const [index, text] of texts.entries()) {
      const number = String(index).padStart(4, "0");
      const lineId = `01900000-0000-7000-8000-00000000${number}`;
      const place = { parentId: garden?.id, position: `z${number}z` };
      const value = { ...place, lineId, kind: 1, text, budgetKind: 0 };
      sync?.make({ case: "lineCreate", value } as never);
    }
  }, texts);
}

const searchCall = "**/foyer.search.v1.SearchService/Search";

async function holdAnswerOf(page: Page, results: object[]): Promise<() => Promise<void>> {
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route(searchCall, async (route) => {
    await promise;
    await route.fulfill({ json: { results } });
  });
  return async () => {
    const answered = page.waitForResponse(searchCall);
    resolve();
    await answered;
  };
}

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
