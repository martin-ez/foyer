import { expect, type Locator, type Page, type TestInfo, test } from "@playwright/test";
import { memberOfItsOwn } from "./google-calendar";
import { upToDate } from "./notes";
import { saveScreenshot } from "./screenshot";
import { allCardsMembers, signIn } from "./sign-in";
import { boxOf, bundleBuildTimeout, createSpaceOfItsOwn, drag } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

/** Signs in as this viewport's member of the checks' own and makes two personal spaces, which
 *  come last in the row, and returns their names in the order they were made. */
async function twoSpaces(page: Page, testInfo: TestInfo): Promise<[string, string]> {
  await signIn(page, memberOfItsOwn(allCardsMembers, testInfo));
  await upToDate(page);
  return [await createSpaceOfItsOwn(page), await createSpaceOfItsOwn(page)];
}

async function showAllCards(page: Page, from: string) {
  await page.evaluate((from) => window.foyerTest?.showAllCards?.(from), from);
  await expect(page.getByRole("heading", { name: "All the cards" })).toBeAttached();
}

function card(page: Page, name: string): Locator {
  const label = name === "Today" ? "Today: " : `${name}, `;
  return page.getByRole("button", { name: new RegExp(`^${escaped(label)}`) });
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function names(page: Page): Locator {
  return page.getByRole("tablist", { name: "The cards" });
}

/** Waits until the card `name` is in front: in the middle of the window, and chosen among the
 *  names. */
async function inFront(page: Page, name: string) {
  await expect(names(page).getByRole("tab", { name, selected: true })).toBeVisible();
  const middle = (page.viewportSize()?.width ?? 0) / 2;
  await expect(async () => {
    const box = await boxOf(card(page, name));
    expect(Math.abs(box.x + box.width / 2 - middle)).toBeLessThan(2);
  }).toPass();
}

test("lays every card in the row's order, from the card it was opened from", async ({
  page,
}, testInfo) => {
  const [first, second] = await twoSpaces(page, testInfo);

  await showAllCards(page, second);

  const row = ["Today", "Calendar", "Inbox", first, second];
  const middles = [];
  for (const name of row) {
    const box = await boxOf(card(page, name));
    middles.push(box.x + box.width / 2);
  }
  expect(middles).toEqual([...middles].sort((a, b) => a - b));

  if (testInfo.project.name === "phone") {
    const tabs = await names(page).getByRole("tab").allTextContents();
    expect(tabs.slice(0, 3)).toEqual(["Today", "Calendar", "Inbox"]);
    expect(tabs.indexOf(first)).toBeLessThan(tabs.indexOf(second));
    await inFront(page, second);
  } else {
    await expect(names(page)).toHaveCount(0);
    const lifted = await boxOf(card(page, second));
    expect(lifted.x).toBeGreaterThanOrEqual(0);
    expect(lifted.x + lifted.width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
    for (const name of ["Inbox", first]) {
      expect(lifted.y).toBeLessThan((await boxOf(card(page, name))).y);
    }
  }
  await saveScreenshot(page, testInfo, "all-cards");

  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: "All the cards" })).toBeHidden();
});

test("opens a card when it's tapped, bringing it to the front first on a phone", async ({
  page,
}, testInfo) => {
  await signIn(page, memberOfItsOwn(allCardsMembers, testInfo));
  await upToDate(page);
  await showAllCards(page, "Inbox");

  const calendar = card(page, "Calendar");
  if (testInfo.project.name === "phone") {
    await calendar.click({ position: { x: (await boxOf(calendar)).width - 8, y: 40 } });
    await inFront(page, "Calendar");
    await expect(page.getByRole("heading", { name: "All the cards" })).toBeAttached();
  }
  await calendar.click();

  await expect(page.getByRole("heading", { name: "All the cards" })).toBeHidden();
});

test("swipes along the cards on a phone, and jumps to one by its name", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone swipes through the cards.");
  const [first, second] = await twoSpaces(page, testInfo);
  await showAllCards(page, second);
  await inFront(page, second);

  await drag(page, card(page, second), { x: 150, y: 0 });
  await inFront(page, first);

  await drag(page, card(page, first), { x: -150, y: 0 });
  await inFront(page, second);

  await drag(page, card(page, second), { x: -150, y: 0 });
  await inFront(page, second);

  await names(page).getByRole("tab", { name: "Calendar" }).click();
  await inFront(page, "Calendar");
  await saveScreenshot(page, testInfo, "all-cards-calendar");
});
