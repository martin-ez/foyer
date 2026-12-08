import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import {
  describeWeekday,
  isInColumn,
  layPaper,
  openWeek,
  show,
  showUpcomingEvents,
  tapInDay,
} from "./calendar-pages";
import { connectAtFakeGoogle, memberOfItsOwn } from "./google-calendar";
import { card, closeAllCards, onPhone, openCard, showArchivedSpaces } from "./moving";
import { saveScreenshot } from "./screenshot";
import { archivedEventMembers, housemate, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  closeItem,
  createSpace,
  createSpaceOfItsOwn,
  drag,
  itemGone,
  itemLayer,
  openApp,
  openDetails,
  openSpace,
  openTaskDetails,
  stickerOf,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 120_000);
});

async function showSpaces(page: Page) {
  await openCard(page, "Inbox");
  await page.getByRole("button", { name: "Spaces", exact: true }).click();
}

async function hideSpaces(page: Page) {
  await page.getByRole("button", { name: "Hide spaces" }).click();
}

async function createSharedSpace(page: Page): Promise<string> {
  const name = `Shared ${randomUUID().slice(0, 8)}`;
  await createSpace(page, name, "shared");
  return name;
}

async function addTaskToDay(page: Page, day: string, space: string): Promise<string> {
  const title = `Return the library books ${Date.now()}`;
  await tapInDay(page, day, 4);
  await page.getByLabel("Title").fill(title);
  await page.getByRole("checkbox", { name: `In ${space}` }).click();
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(stickerOf(page, title)).toBeVisible();
  await saved(page);
  return title;
}

async function writeOnTaskPage(page: Page, title: string, words: string) {
  const layer = itemLayer(page, title);
  await layer.getByRole("button", { name: "Add text" }).click();
  await expect(layer.getByText("Tap the page where the text goes.")).toBeVisible();
  const box = await boxOf(layer.getByLabel(title, { exact: true }));
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.3);
  await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
  await page.keyboard.type(words);
  await layer.getByRole("button", { name: "Done" }).click();
  await expect(layer.getByRole("button", { name: words, exact: true })).toBeVisible();
  await saved(page);
}

test(
  "archives a shared space out of the cards and every list and picker on each device, keeps its tasks on the calendar read-only, and restores it",
  { tag: oneViewport },
  async ({ page, browser }, testInfo) => {
    const weeks = testInfo.project.name === "ipad" ? 21 : 22;
    await openApp(page);
    const space = await createSharedSpace(page);
    await openCard(page, "Calendar");
    await openWeek(page, weeks);
    const wednesday = await describeWeekday(page, weeks, 2);
    const friday = await describeWeekday(page, weeks, 4);
    const title = await addTaskToDay(page, wednesday, space);
    const words = `Bring the receipt ${randomUUID().slice(0, 8)}`;
    await stickerOf(page, title).click();
    await writeOnTaskPage(page, title, words);
    await closeItem(page, title);
    const own = await createSpaceOfItsOwn(page);
    await openSpace(page, own);
    const ownTask = await addTask(page);
    const theirs = await (await browser.newContext({ ...testInfo.project.use })).newPage();
    await signIn(theirs, housemate);
    await upToDate(theirs);
    await showSpaces(theirs);
    await expect(theirs.getByRole("button", { name: `Open ${space}` })).toBeVisible();
    await openSpace(page, space);

    await page.getByRole("button", { name: "Spaces", exact: true }).click();
    await page.getByRole("button", { name: `Archive ${space}` }).click();

    await expect(page.getByText("Archived · restore it to change it")).toBeVisible();
    await expectOnAnotherDevice(theirs.getByRole("button", { name: `Open ${space}` })).toBeHidden();
    for (const device of [page, theirs]) {
      const archived = await showArchivedSpaces(device);
      await expect(archived.getByRole("button", { name: `Restore ${space}` })).toBeVisible();
      await expect(card(device, space)).toHaveCount(0);
    }
    await saveScreenshot(theirs, testInfo, "archived-space-among-the-cards");
    await closeAllCards(page);
    await openCard(page, "Inbox");
    await page.getByRole("button", { name: "All lists" }).click();
    await expect(page.getByRole("list", { name: "Today" })).toBeVisible();
    await expect(page.getByRole("list", { name: space })).toHaveCount(0);
    await page.getByRole("button", { name: "Hide all lists" }).click();
    await openSpace(page, own);
    await openTaskDetails(page, ownTask);
    await page.getByLabel("Put it under another task").fill(title);
    await expect(page.getByRole("button", { name: /^Put under/ })).toHaveCount(0);
    await closeItem(page, ownTask);

    await openCard(page, "Calendar");
    await tapInDay(page, friday, 6);
    await expect(page.getByText(`Add to ${friday}`)).toBeVisible();
    await expect(page.getByRole("checkbox", { name: `In ${space}` })).toHaveCount(0);
    await page.getByRole("button", { name: "Close" }).click();

    const sticker = page.getByRole("button", { name: new RegExp(`^Task: ${title}, .*archived$`) });
    const before = await boxOf(sticker);
    await drag(page, sticker, { x: before.width * 2, y: before.height * 2 });
    expect(await boxOf(sticker)).toEqual(before);
    await expect(page.getByRole("checkbox", { name: `Done: ${title}` })).toBeDisabled();
    await sticker.click();
    const addText = itemLayer(page, title).getByRole("button", { name: "Add text" });
    await expect(itemLayer(page, title)).toBeVisible();
    await expect(addText).toHaveCount(0);
    const written = itemLayer(page, title).getByRole("button", { name: words, exact: true });
    await expect(written).toBeDisabled();
    await written.click({ force: true });
    await expect(page.getByRole("textbox", { name: "Text" })).toHaveCount(0);
    await openDetails(page, title);
    await expect(page.getByText(`In ${space}, which is archived.`, { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete task" })).toHaveCount(0);
    await saveScreenshot(page, testInfo, "archived-task-on-calendar");
    await closeItem(page, title);

    await theirs.getByRole("button", { name: `Restore ${space}` }).click();

    await expectOnAnotherDevice(sticker).toHaveCount(0);
    expect(await isInColumn(page, stickerOf(page, title), wednesday)).toBe(true);
    await showSpaces(page);
    await expect(page.getByRole("button", { name: `Open ${space}` })).toBeVisible();
    await hideSpaces(page);
    await openCard(page, "Calendar");
    await stickerOf(page, title).click();
    await expect(addText).toBeVisible();
    await openDetails(page, title);
    await page.getByRole("button", { name: "Delete task" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await itemGone(page, title);
    await expect(stickerOf(page, title)).toBeHidden();
  },
);

test(
  "leaves an archived space's events out of Upcoming events, and opens them read-only",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    await signIn(page, memberOfItsOwn(archivedEventMembers, testInfo));
    await upToDate(page);
    await connectAtFakeGoogle(page, /^Continue as /);
    const dinner = `Dinner ${Date.now()}`;
    await showUpcomingEvents(page);
    await page.getByRole("button", { name: "New event" }).click();
    await page.getByLabel("Title").fill(dinner);
    await page.getByRole("checkbox", { name: "All day" }).click();
    const tomorrow = await page.evaluate(() => {
      const day = new Date();
      day.setDate(day.getDate() + 1);
      const two = (value: number) => String(value).padStart(2, "0");
      return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
    });
    await page.getByLabel("First day").fill(tomorrow);
    await page.getByLabel("Last day").fill(tomorrow);
    await page.getByRole("checkbox", { name: "In Personal" }).click();
    await page.getByRole("button", { name: "Add event" }).click();
    const upcoming = page.getByRole("list", { name: "Upcoming events" });
    await expect(upcoming.getByLabel(`Event: ${dinner}`)).toBeVisible();

    await showSpaces(page);
    await page.getByRole("button", { name: "Archive Personal" }).click();
    await hideSpaces(page);
    await openCard(page, "Calendar");

    await expect(upcoming.getByLabel(`Event: ${dinner}`)).toHaveCount(0);
    await show(page, "Day");
    await page.getByRole("button", { name: "Next day" }).click();
    if (onPhone(page)) await layPaper(page, "Day page");
    await page.getByRole("button", { name: `Event: ${dinner}, archived` }).click();
    await openDetails(page, dinner);
    await expect(page.getByText("In Personal, which is archived.", { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete event" })).toHaveCount(0);
    await saveScreenshot(page, testInfo, "archived-event-on-calendar");
    await closeItem(page, dinner);

    const archived = await showArchivedSpaces(page);
    await archived.getByRole("button", { name: "Restore Personal" }).click();
    await closeAllCards(page);
    await showUpcomingEvents(page);
    await expect(upcoming.getByLabel(`Event: ${dinner}`)).toBeVisible();
  },
);
