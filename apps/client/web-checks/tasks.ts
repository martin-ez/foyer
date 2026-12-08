import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";
import { allCardsHeading, card, openCard, showAllCards } from "./moving";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";

/** How long the first visit may wait while Expo builds the app's bundle. */
export const bundleBuildTimeout = 120_000;

/** Signs in, and waits until the household is up to date. */
export async function openApp(page: Page) {
  await signIn(page);
  await upToDate(page);
}

/** Makes a space named `name`, shared or personal, with New space among all the cards, and waits
 *  until it's saved. Leaves the view it was on in front. */
export async function createSpace(page: Page, name: string, kind: "shared" | "personal") {
  await showAllCards(page);
  await page.getByRole("button", { name: "New space" }).click();
  await page.getByLabel("Space name").fill(name);
  await page.getByRole("button", { name: `Create ${kind}` }).click();
  await expect(card(page, name)).toBeAttached();
  await saved(page);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(allCardsHeading(page)).toBeHidden();
}

/** Creates a personal space of the check's own, so that no other check adds to its list, and
 *  returns its name once it's saved. Leaves the view it was on in front. */
export async function createSpaceOfItsOwn(page: Page): Promise<string> {
  const name = `Space ${randomUUID().slice(0, 8)}`;
  await createSpace(page, name, "personal");
  return name;
}

/** Opens the space `name`'s view, on its list, bringing the list back if its notebook was left
 *  on its own. */
export async function openSpace(page: Page, name: string) {
  await openCard(page, name);
  const back = page.getByRole("button", { name: "Bring the list back beside the notebook" });
  const down = page.getByRole("button", { name: `Back to ${name}`, exact: true });
  if (await back.isVisible()) await back.click();
  else if (await down.isVisible()) await down.click();
  await expect(viewTitle(page)).toHaveText(name);
}

/** Signs in, creates a space of the check's own and opens its list, and returns its name. */
export async function openSpaceOfItsOwn(page: Page): Promise<string> {
  await openApp(page);
  const name = await createSpaceOfItsOwn(page);
  await openSpace(page, name);
  return name;
}

/** The open view's title, such as "Inbox", or an open task's. */
export function viewTitle(page: Page): Locator {
  return page.getByRole("heading").first();
}

/** Adds a task with a title of its own to the open space, and returns the title once it's saved. */
export async function addTask(
  page: Page,
  title = `Water the plants ${Date.now()}`,
): Promise<string> {
  await page.getByRole("textbox", { name: "New task", exact: true }).fill(title);
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(taskRow(page, title)).toBeVisible();
  await saved(page);
  return title;
}

/** Another tab signed in as the same member, so another of their devices, on the list of the
 *  space `name`. */
export async function sameMemberOnAnotherDevice(page: Page, name: string): Promise<Page> {
  const other = await page.context().newPage();
  await openApp(other);
  await openSpace(other, name);
  return other;
}

/** A task's row in the open view's lists, which opens the task when tapped. */
export function taskRow(page: Page, title: string): Locator {
  return page.getByRole("listitem").filter({ hasText: title }).getByRole("button").first();
}

/** A task's sticker on the open page. */
export function stickerOf(page: Page, title: string): Locator {
  return page.getByRole("button", { name: `Task: ${title}` });
}

/** Where something is on the screen. */
export async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("It isn't shown");
  return box;
}

/** Drags a sticker by this many screen pixels, from its centre as it is just before the drag, and
 *  returns where it was then. */
export async function drag(page: Page, sticker: Locator, by: { x: number; y: number }) {
  const box = await boxOf(sticker);
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + by.x, start.y + by.y, { steps: 8 });
  await page.mouse.up();
  return box;
}

/** Today's date in the browser's own time zone, as the app works it out. */
export function todayInBrowser(page: Page): Promise<string> {
  return page.evaluate(() => {
    const now = new Date();
    const two = (value: number) => String(value).padStart(2, "0");
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  });
}

/** The day `days` from today in the browser's own time zone, as a date and as a list's rows say
 *  it, such as "Fri 4 Dec". */
export function dayInBrowser(page: Page, days: number): Promise<{ date: string; said: string }> {
  return page.evaluate((offset) => {
    const now = new Date();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const two = (value: number) => String(value).padStart(2, "0");
    const format = { weekday: "short", day: "numeric", month: "short" } as const;
    return {
      date: `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`,
      said: new Intl.DateTimeFormat(undefined, format).format(day),
    };
  }, days);
}

/** Adds a task titled `title` to the open space, dated `date` and at `time` if given, and returns
 *  its title once it's saved, with the list back in front. */
export async function addDatedTask(
  page: Page,
  date: string,
  { title = `Renew the car tax ${Date.now()}`, time = "" } = {},
): Promise<string> {
  await addTask(page, title);
  await taskRow(page, title).click();
  await page.getByLabel("Date").fill(date);
  if (time) await page.getByLabel("Time").fill(time);
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await saved(page);
  return title;
}
