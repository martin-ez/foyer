import { expect, type Locator, type Page } from "@playwright/test";
import { captureField, captureSheet, closeCapture, openCapture } from "../web-checks/capture";
import {
  allCardsHeading,
  backToTheCards,
  card,
  cardNames,
  fingerOn,
  middleOf,
  openCard,
  upToDateAmongTheCards,
} from "../web-checks/moving";
import { member } from "../web-checks/sign-in";
import {
  boxOf,
  closeItem,
  dayInBrowser,
  openDetails,
  openFromList,
  pickTaskWhen,
} from "../web-checks/tasks";
import { motionChecksBackend, stillFor, test, untilStill } from "./measure";

/** Where what `locator` finds lies once nothing on the page has moved for a while, to touch it. */
export async function restingBoxOf(page: Page, locator: Locator) {
  await untilStill(page);
  return boxOf(locator);
}

/** The middle of what `locator` finds once nothing on the page has moved for a while. */
export async function restingMiddleOf(page: Page, locator: Locator) {
  return middleOf(await restingBoxOf(page, locator));
}

/** Taps `at` with a finger, as a phone or an iPad does. */
export async function tap(page: Page, at: { x: number; y: number }) {
  const finger = await fingerOn(page);
  await finger.down(at);
  await finger.up(60);
}

/** Slides `finger` from `from` to `to` and lifts it, in twelve moves a screen's frame apart, as a
 *  finger does. */
export async function slide(
  page: Page,
  finger: Awaited<ReturnType<typeof fingerOn>>,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  await finger.down(from);
  for (let step = 1; step <= 12; step++) {
    await page.waitForTimeout(16);
    await finger.move({
      x: from.x + ((to.x - from.x) * step) / 12,
      y: from.y + ((to.y - from.y) * step) / 12,
    });
  }
  await finger.up();
}

/** The spaces the motion checks' household holds besides the Inbox and the Calendar, with what each
 *  has to do, as a household's would: about a screen's worth of tasks. */
export const spaces = {
  House: [
    "Call the plumber about the kitchen tap",
    "Change the bedroom light bulb",
    "Clean the gutters",
    "Book the boiler service",
    "Fix the wobbly chair",
    "Hang the hallway mirror",
    "Sort the recycling",
    "Water the plants",
  ],
  Groceries: [
    "Oat milk",
    "Eggs",
    "Bread",
    "Apples",
    "Coffee beans",
    "Rice",
    "Tomatoes",
    "Washing-up liquid",
  ],
} as const;

const inbox = [
  "Reply to the school about the trip",
  "Renew the car insurance",
  "Pick up the dry cleaning",
  "Send the birthday card",
  "Return the library books",
  "Look up summer camps",
];

let household = "";

/** Signs in to the household the motion checks share in this project's run, filling it first, the
 *  first time, with spaces of tasks, House's dated a day apart from three days ago to three ahead.
 *  Signs in as `email`, another of the checks' members, once it's filled. */
export async function openHousehold(page: Page, email = member) {
  const first = household === "";
  if (first && email !== member) throw new Error("The household is filled by its first member");
  if (first) household = `motion-${test.info().project.name}-${Date.now()}`;
  await page.goto(
    `${motionChecksBackend}/auth/dev?email=${encodeURIComponent(email)}&household=${household}`,
  );
  if (first) await fill(page);
  await upToDateAmongTheCards(page);
}

async function fill(page: Page) {
  await expect(backToTheCards(page)).toBeVisible({ timeout: 60_000 });
  for (const [name, kind] of [
    ["House", "personal"],
    ["Groceries", "shared"],
  ] as const) {
    await showCards(page);
    await page.getByRole("button", { name: "New space" }).click();
    await page.getByLabel("Space name").fill(name);
    await page.getByRole("button", { name: `Create ${kind}` }).click();
    await expect(card(page, name)).toBeAttached();
    await page.evaluate(stillFor, 300);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(allCardsHeading(page)).toBeHidden();
  }
  await openCard(page, "Inbox");
  await captureTasks(page, inbox);
  for (const [name, tasks] of Object.entries(spaces)) {
    await openCard(page, name);
    await captureTasks(page, tasks);
  }
  await openCard(page, "House");
  for (const [index, title] of spaces.House.slice(0, 7).entries()) {
    const days = index - 3;
    await page.evaluate(stillFor, 300);
    await openFromList(page, title);
    await page.evaluate(stillFor, 300);
    await openDetails(page, title);
    await page.evaluate(stillFor, 300);
    await pickTaskWhen(page, (await dayInBrowser(page, days)).date);
    await page.getByRole("button", { name: "Save" }).click();
    await page.evaluate(stillFor, 300);
    await closeItem(page, title);
  }
}

/** Adds the tasks `titles` to the view in front with the capture, as the household is filled. */
export async function captureTasks(page: Page, titles: readonly string[]) {
  await openCapture(page);
  for (const title of titles) {
    await captureField(page).fill(title);
    await captureField(page).press("Enter");
    await expect(captureSheet(page).getByRole("status")).toContainText(`“${title}” is in`);
  }
  await closeCapture(page);
}

/** Shows all the cards, unless they're shown. */
export async function showCards(page: Page) {
  if ((await allCardsHeading(page).count()) > 0) return;
  await backToTheCards(page).click();
  await expect(allCardsHeading(page)).toBeAttached();
}

/** Opens the card `name` among all the cards, from wherever the app is, unless its view is in
 *  front already. */
export async function inView(page: Page, name: string) {
  const front = page.getByRole("heading", { name, exact: true });
  if ((await allCardsHeading(page).count()) === 0 && (await front.count()) > 0) return;
  await showCards(page);
  if (await cardNames(page).isVisible()) {
    await cardNames(page).getByRole("tab", { name, exact: true }).click();
  }
  await card(page, name).click();
  await expect(allCardsHeading(page)).toBeHidden();
}
