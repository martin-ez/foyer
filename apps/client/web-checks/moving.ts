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

/** The heading of the view of all the cards, which screen readers find. */
export function allCardsHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "All the cards", exact: true });
}

/** The handle of the view in front: its title, which goes out to all the cards. */
export function titleHandle(page: Page): Locator {
  return page.getByRole("button", { name: /: show all the cards$/ });
}

/** The card named `name` among all the cards: Calendar, Inbox or a space's name. */
export function card(page: Page, name: string): Locator {
  return page.getByRole("button", {
    name: new RegExp(`^(?!.*: show all the cards$)${escaped(`${name}, `)}`),
  });
}

/** The cards' names under the row, on a phone. */
export function cardNames(page: Page): Locator {
  return page.getByRole("tablist", { name: "The cards" });
}

/** Taps the title of the view in front, and waits until all the cards have come in around it,
 *  hiding the view from screen readers. */
export async function showAllCards(page: Page) {
  await titleHandle(page).click();
  await cardsCameIn(page);
}

/** Waits until all the cards have come in, hiding the view in front from screen readers. */
export async function cardsCameIn(page: Page) {
  await expect(allCardsHeading(page)).toBeAttached();
  await expect(titleHandle(page)).toHaveCount(0);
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
