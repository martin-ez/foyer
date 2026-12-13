import { expect, type Locator, type Page } from "@playwright/test";

/** Whether the page lays the app out for a phone, as the app does below 700 points wide. */
export function onPhone(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) < 700;
}

/** Pulls the paper lying over a phone's list off it, such as the Calendar's week or a space's
 *  notebook, by panning its page down from its top near the right edge, clear of what's written
 *  near its top-left corner and of the stickers along a week's days. */
export async function pullPaperOff(page: Page) {
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  await page.mouse.move(width * 0.85, height * 0.68);
  await page.mouse.down();
  await page.mouse.move(width * 0.85, height * 0.99, { steps: 12 });
  await page.mouse.up();
}

/** A finger on the page's touch screen that touches, moves and lifts, each `afterMs` after the
 *  last, as on a phone or an iPad. */
export async function fingerOn(page: Page) {
  const touch = await page.context().newCDPSession(page);
  let time = Date.now();
  const send = (
    type: "touchStart" | "touchMove" | "touchEnd",
    at: { x: number; y: number } | null,
    afterMs: number,
  ) => {
    time += afterMs;
    return touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: at ? [{ x: at.x, y: at.y, id: 1 }] : [],
      timestamp: time / 1000,
    });
  };
  return {
    down: (at: { x: number; y: number }) => send("touchStart", at, 0),
    move: (at: { x: number; y: number }, afterMs = 16) => send("touchMove", at, afterMs),
    up: (afterMs = 16) => send("touchEnd", null, afterMs),
  };
}

/** Stops the page's clock, installed with `page.clock.install()` before the app opened, so that
 *  what moves stays where it is until the check moves the clock on with `page.clock.runFor`. */
export async function stopTheClock(page: Page) {
  await expect(async () => {
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 50);
  }).toPass();
}

/** Taps `at` with `finger` while the page's clock is stopped, moving the clock on as it touches. */
export async function tapOnStoppedClock(
  page: Page,
  finger: Awaited<ReturnType<typeof fingerOn>>,
  at: { x: number; y: number },
) {
  await finger.down(at);
  await page.clock.runFor(30);
  await finger.up(30);
}

/** The middle of the box `box`, such as a button's, to touch it. */
export function middleOf(box: { x: number; y: number; width: number; height: number }) {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The heading of the view of all the cards, which screen readers find. */
export function allCardsHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "All the cards", exact: true });
}

/** The handle of the view in front: its title, which a pull down takes out to all the cards. */
export function titleHandle(page: Page): Locator {
  return page
    .getByRole("heading")
    .filter({ hasNotText: /^All the cards$/ })
    .first();
}

/** The back button before the title of the view in front, which goes out to all the cards. */
export function backToTheCards(page: Page): Locator {
  return page.getByRole("button", { name: "Back to all the cards", exact: true });
}

/** The card named `name` among all the cards: Calendar, Inbox or a space's name. */
export function card(page: Page, name: string): Locator {
  return page.getByRole("button", {
    name: new RegExp(`^${escaped(`${name}, `)}`),
  });
}

/** The cards' names under the row, on a phone. */
export function cardNames(page: Page): Locator {
  return page.getByRole("tablist", { name: "The cards" });
}

/** Taps the back button of the view in front, and waits until all the cards have come in around
 *  it, hiding the view from screen readers. */
export async function showAllCards(page: Page) {
  await backToTheCards(page).click();
  await cardsCameIn(page);
}

/** Waits until all the cards have come in, hiding the view in front from screen readers. */
export async function cardsCameIn(page: Page) {
  await expect(allCardsHeading(page)).toBeAttached();
  await expect(backToTheCards(page)).toHaveCount(0);
}

/** Goes out to all the cards and opens the card named `name`, choosing it by its name first on a
 *  phone, and waits until its view is in front. */
export async function openCard(page: Page, name: string) {
  await showAllCards(page);
  await openCardAmongTheCards(page, name);
}

/** Opens the card named `name` among all the cards, choosing it by its name first on a phone, and
 *  waits until its view is in front. */
export async function openCardAmongTheCards(page: Page, name: string) {
  if (await cardNames(page).isVisible()) {
    await cardNames(page).getByRole("tab", { name, exact: true }).click();
  }
  await card(page, name).click();
  await expect(allCardsHeading(page)).toBeHidden();
}

/** Goes out to all the cards and lists the archived spaces, under the cards' names on a phone and
 *  beside Close on a wider screen, and gives the list. */
export async function showArchivedSpaces(page: Page): Promise<Locator> {
  await showAllCards(page);
  const archived = (await cardNames(page).isVisible())
    ? cardNames(page).getByRole("tab", { name: "Archived" })
    : page.getByRole("button", { name: "Archived", exact: true });
  await archived.click();
  return page.getByRole("list", { name: "Archived spaces" });
}

/** Goes back into the view all the cards were shown from. */
export async function closeAllCards(page: Page) {
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(allCardsHeading(page)).toBeHidden();
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Goes out to all the cards, waits until they say the open tab is up to date with the household,
 *  as anyone can read it there, and goes back into the view. Production builds tell checks nothing
 *  else of it. */
export async function upToDateAmongTheCards(page: Page) {
  await showAllCards(page);
  await expect(page.getByText("Up to date", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(allCardsHeading(page)).toBeHidden();
}
