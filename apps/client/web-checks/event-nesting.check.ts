import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { openWeekdayPage, weekdayDateInBrowser } from "./calendar-pages";
import { addCapturedEvent, captureEvent, pickDay, pickSpace } from "./capture";
import { connectAtFakeGoogle } from "./google-calendar";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  askWhereToMove,
  bundleBuildTimeout,
  closeItem,
  createSpaceOfItsOwn,
  documentLine,
  itemLayer,
  listLines,
  openDetails,
  openFromList,
  openSpace,
  openTaskDetails,
} from "./tasks";

function titleField(page: Page) {
  return page.getByRole("textbox", { name: "Title", exact: true });
}

function eventSticker(page: Page, title: string) {
  return page.getByRole("button", { name: `Event: ${title}` });
}

function eventRow(page: Page, parent: string, title: string) {
  return itemLayer(page, parent).getByRole("button", { name: `Event: ${title}`, exact: true });
}

const itsWeeks = 29;

async function addEventOnItsDay(page: Page, title: string, space: string) {
  await captureEvent(page);
  await titleField(page).fill(title);
  const date = await weekdayDateInBrowser(page, itsWeeks, 3);
  await pickDay(page, date);
  await page.getByRole("checkbox", { name: "All day" }).click();
  await pickSpace(page, space);
  await addCapturedEvent(page, title);
  const itsDay = await openWeekdayPage(page, itsWeeks, 3);
  await expect(itsDay.getByRole("button", { name: `Event: ${title}` })).toBeVisible();
}

test(
  "puts an event under a task, shows it in the task's document and list, offers the task only spaces with a Google calendar, and takes it out",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    test.setTimeout(bundleBuildTimeout + 120_000);
    await signIn(page);
    await upToDate(page);
    await connectAtFakeGoogle(page, /^Continue as /);
    const stamp = Date.now();
    await openSpace(page, "Personal");
    const party = await addTask(page, `Party ${stamp}`);
    await openFromList(page, party);
    let moving = await askWhereToMove(page, party);
    await expect(moving.getByRole("button", { name: "Move to Inbox" })).toBeVisible();
    await moving.getByRole("button", { name: "Close", exact: true }).click();
    await closeItem(page, party);
    const dinner = `Dinner ${Date.now()}`;
    await addEventOnItsDay(page, dinner, "Personal");

    await eventSticker(page, dinner).click();
    await openDetails(page, dinner);
    await page.getByLabel("Put it under another item").fill(party);
    await page.getByRole("button", { name: `Put under “${party}”` }).click();

    await expect(page.getByText(`Under “${party}”`)).toBeVisible();
    await saveScreenshot(page, testInfo, "event-editor-under-task");
    await page.getByRole("button", { name: `Open “${party}”` }).click();
    await expect(itemLayer(page, party)).toBeVisible();
    moving = await askWhereToMove(page, party);
    await expect(moving.getByRole("button", { name: "Move to Inbox" })).toBeHidden();
    await moving.getByRole("button", { name: "Close", exact: true }).click();
    await closeItem(page, party);
    await closeItem(page, dinner);

    const garden = await createSpaceOfItsOwn(page);
    await openSpace(page, garden);
    const weeding = await addTask(page, `Weeding ${stamp}`);
    await openSpace(page, "Inbox");
    const errand = await addTask(page, `Errand ${stamp}`);
    await openSpace(page, "Personal");
    await openTaskDetails(page, party);
    await expect(page.getByRole("button", { name: "Delete task" })).toBeVisible();
    await page.getByLabel("Put it under another item").fill(String(stamp));
    await expect(
      page.getByRole("button", { name: `Put under “${weeding}” in ${garden}` }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: `Put under “${errand}” in the Inbox` }),
    ).toBeHidden();
    await saveScreenshot(page, testInfo, "task-holding-event-offers");
    await page.getByLabel("Put it under another item").fill("");
    await closeItem(page, party);
    await openFromList(page, party);
    moving = await askWhereToMove(page, party);
    await expect(moving.getByRole("button", { name: `Move to ${garden}` })).toBeVisible();
    await expect(moving.getByRole("button", { name: "Move to Inbox" })).toBeHidden();
    await moving.getByRole("button", { name: "Close", exact: true }).click();
    await closeItem(page, party);

    await openSpace(page, "Personal");
    await openFromList(page, party);
    await expect(itemLayer(page, party)).toBeVisible();
    await expect(eventRow(page, party, dinner)).toBeVisible();
    await saveScreenshot(page, testInfo, "event-in-task-document");
    await closeItem(page, party);

    const list = page.getByRole("list", { name: "Personal" });
    const names = await list.getByRole("listitem").allTextContents();
    const at = names.findIndex((name) => name.startsWith(party));
    expect(names[at + 1]?.startsWith(dinner)).toBe(true);
    await saveScreenshot(page, testInfo, "event-under-task-in-list");
    await list.getByRole("button", { name: `Event: ${dinner}` }).click();
    await openDetails(page, dinner);
    await expect(titleField(page)).toHaveValue(dinner);
    await closeItem(page, dinner);

    await openFromList(page, party);
    await eventRow(page, party, dinner).click();
    await openDetails(page, dinner);
    await expect(titleField(page)).toHaveValue(dinner);
    await page.getByRole("button", { name: `Take it out of “${party}”` }).click();

    await expect(page.getByText(`Under “${party}”`)).toBeHidden();
    await saved(page);
    await closeItem(page, dinner);
    await expect(eventRow(page, party, dinner)).toBeHidden();
    await closeItem(page, party);
    await expect(list.getByRole("button", { name: `Event: ${dinner}` })).toBeHidden();
    const itsDay = await openWeekdayPage(page, itsWeeks, 3);
    await expect(itsDay.getByRole("button", { name: `Event: ${dinner}` })).toBeVisible();
  },
);

test(
  "puts a task under an event from its details, naming the event's day, and lists it in the event's document",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    test.setTimeout(bundleBuildTimeout + 120_000);
    await signIn(page);
    await upToDate(page);
    await connectAtFakeGoogle(page, /^Continue as /);
    const stamp = Date.now();
    await openSpace(page, "Personal");
    const wine = await addTask(page, `Wine ${stamp}`);
    const dinner = `Dinner ${stamp}`;
    await addEventOnItsDay(page, dinner, "Personal");
    const itsDay = await page.evaluate(
      (date) =>
        new Intl.DateTimeFormat(undefined, {
          weekday: "short",
          day: "numeric",
          month: "short",
        }).format(new Date(`${date}T00:00`)),
      await weekdayDateInBrowser(page, itsWeeks, 3),
    );

    await openSpace(page, "Personal");
    await openTaskDetails(page, wine);
    await page.getByLabel("Put it under another item").fill(String(stamp));
    const putUnder = page.getByRole("button", { name: `Put under “${dinner}” on ${itsDay}` });
    await expect(putUnder).toBeVisible();
    await saveScreenshot(page, testInfo, "task-offered-an-event");
    await putUnder.click();

    await expect(page.getByText(`Under “${dinner}”`)).toBeVisible();
    await page.getByRole("button", { name: `Open “${dinner}”` }).click();
    await expect(itemLayer(page, dinner)).toBeVisible();
    await expect(await documentLine(page, dinner, wine)).toBeVisible();
    await saveScreenshot(page, testInfo, "task-in-event-document");
    await saved(page);
  },
);

test("offers to open an event to write in it from a line under it in its space's list, never text there, and lists a task typed there under it", {
  tag: oneViewport,
}, async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 120_000);
  await signIn(page);
  await upToDate(page);
  await connectAtFakeGoogle(page, /^Continue as /);
  const stamp = Date.now();
  const dinner = `Dinner ${stamp}`;
  const table = "Table for six at eight.";
  const wine = "Buy wine";
  await openSpace(page, "Personal");
  const party = await addTask(page, `Party ${stamp}`);
  await addEventOnItsDay(page, dinner, "Personal");
  await eventSticker(page, dinner).click();
  await openDetails(page, dinner);
  await page.getByLabel("Put it under another item").fill(party);
  await page.getByRole("button", { name: `Put under “${party}”` }).click();
  await expect(page.getByText(`Under “${party}”`)).toBeVisible();
  await closeItem(page, dinner);
  await openSpace(page, "Personal");
  await page
    .getByRole("list", { name: "Personal" })
    .getByRole("button", { name: "New task", exact: true })
    .click();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.type("/");

  const under = page.getByRole("menu", { name: "Under an event", exact: true });
  await expect(under).toContainText("Text and headings go in its document");
  await expect(under.getByRole("menuitem")).toHaveCount(2);
  await under.getByRole("menuitem", { name: /^Open the event to write/ }).click();
  await expect(itemLayer(page, dinner)).toBeVisible();
  await page.keyboard.type(table);
  await expect(await documentLine(page, dinner, table)).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.type(`[ ] ${wine}`);
  await expect(await documentLine(page, dinner, wine)).toBeVisible();
  await saved(page);
  await closeItem(page, dinner);

  const list = page.getByRole("list", { name: "Personal" });
  await expect(list.getByRole("button", { name: `Event: ${dinner}` })).toBeVisible();
  await expect.poll(() => listLines(page, "Personal")).toContain(`[ ] ${wine}`);
});
