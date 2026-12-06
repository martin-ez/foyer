import { expect, type Page, test } from "@playwright/test";
import { connectAtFakeGoogle, memberOfItsOwn } from "./google-calendar";
import { newNote, openNotebookOf, upToDate } from "./notes";
import { saveScreenshot } from "./screenshot";
import { cardsMembers, signIn } from "./sign-in";
import {
  addTask,
  bundleBuildTimeout,
  createSpaceOfItsOwn,
  openSpace,
  stickerOf,
  todayInBrowser,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 120_000);
});

async function addTaskForToday(page: Page, title: string) {
  await addTask(page, title);
  await stickerOf(page, title).click();
  await page.getByLabel("Date").fill(await todayInBrowser(page));
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText(/not saved yet/)).toBeHidden();
}

async function addEventOnNow(page: Page, space: string, title: string) {
  const today = await todayInBrowser(page);
  const hour = await page.evaluate(() => new Date().getHours());
  const two = (value: number) => String(value).padStart(2, "0");
  await page.getByRole("tab", { name: "Calendar" }).click();
  await page.getByRole("button", { name: "New event" }).click();
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await page.getByLabel("First day").fill(today);
  await page.getByLabel("Starts at").fill(`${two(hour)}:00`);
  await page.getByLabel("Last day").fill(today);
  await page.getByLabel("Ends at").fill(hour < 22 ? `${two(hour + 2)}:00` : "23:59");
  await page.getByRole("checkbox", { name: `In ${space}` }).click();
  await page.getByRole("button", { name: "Add event" }).click();
  await expect(page.getByText(/not saved yet/)).toBeHidden();
}

async function showCards(page: Page) {
  await page.evaluate(() => window.foyerTest?.showCards?.());
  await expect(page.getByRole("heading", { name: "Every card" })).toBeVisible();
}

test("shows each place's card with what's there now, and each state a card takes", async ({
  page,
}, testInfo) => {
  await signIn(page, memberOfItsOwn(cardsMembers, testInfo));
  await upToDate(page);
  await connectAtFakeGoogle(page, /^Continue as /);
  const space = await createSpaceOfItsOwn(page);
  await openSpace(page, space);
  for (const title of ["Renew the car tax", "Bins out", "Call the plumber"]) {
    await addTaskForToday(page, title);
  }
  await openSpace(page, "Inbox");
  await addTask(page, "Light bulbs");
  await addTask(page, "Book flights");
  await openNotebookOf(page, space);
  await newNote(page, "Garden ideas");
  await addEventOnNow(page, space, "Dentist");

  await showCards(page);

  const today = page.getByRole("button", { name: /^Today: Dentist at .+, 3 tasks$/ });
  const calendar = page.getByRole("button", { name: /^Calendar, \w+ \d{4}$/ });
  const inbox = page.getByRole("button", { name: "Inbox, 2 to sort" });
  const ownSpace = page.getByRole("button", { name: `${space}, 3 open, 1 note` });
  for (const card of [today, calendar, inbox, ownSpace]) await expect(card.first()).toBeVisible();
  await saveScreenshot(page, testInfo, "cards-faces");

  await ownSpace.first().scrollIntoViewIfNeeded();
  await saveScreenshot(page, testInfo, "cards-space");

  await page.getByRole("heading", { name: "States" }).evaluate((heading) => {
    heading.scrollIntoView({ block: "start" });
  });
  await saveScreenshot(page, testInfo, "cards-states");

  const inTray = ownSpace.last();
  await inTray.click();
  await inTray.evaluate((card) => card.scrollIntoView({ block: "center" }));
  await saveScreenshot(page, testInfo, "cards-tray");

  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: "Every card" })).toBeHidden();
});

test("keeps a card's face up to date as things change", async ({ page }, testInfo) => {
  await signIn(page, memberOfItsOwn(cardsMembers, testInfo));
  await upToDate(page);
  await openSpace(page, "Inbox");
  await showCards(page);
  const waiting = await page
    .getByRole("button", { name: /^Inbox, \d+ to sort$/ })
    .first()
    .getAttribute("aria-label");
  const before = Number(waiting?.match(/(\d+) to sort/)?.[1]);
  await page.getByRole("button", { name: "Close" }).click();

  await addTask(page, "Ask Sam about the ladder");
  await showCards(page);

  await expect(
    page.getByRole("button", { name: `Inbox, ${before + 1} to sort` }).first(),
  ).toBeVisible();
});
