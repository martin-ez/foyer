import { expect, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { openDayFromToday } from "./calendar-pages";
import { connectAtFakeGoogle } from "./google-calendar";
import { dayOnMonth, pickOnMonth } from "./month-picker";
import { freshPage, noteMenu, notePage, openNotebookOf } from "./notes";
import { saveScreenshot } from "./screenshot";
import { member, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  bundleBuildTimeout,
  chooseRepeat,
  closeItem,
  detailsOf,
  documentLine,
  itemLayer,
  openDetails,
  openFromDocument,
  openFromList,
  openSpace,
  openTaskDetails,
  pickTaskWhen,
  taskRow,
  todayInBrowser,
} from "./tasks";

function whatChanges(page: Page) {
  return page.getByRole("list", { name: "What changes" });
}

function turnQuestion(page: Page) {
  return page.getByRole("group", { name: "Turn into an event" });
}

async function eventsOnDay(page: Page, days: number, titles: string[]) {
  const day = await openDayFromToday(page, days);
  return titles.map((title) => day.getByRole("button", { name: `Event: ${title}` }));
}

function tomorrowInBrowser(page: Page): Promise<string> {
  return page.evaluate(() => {
    const day = new Date();
    day.setDate(day.getDate() + 1);
    const two = (value: number) => String(value).padStart(2, "0");
    return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
  });
}

async function anotherDevice(page: Page): Promise<Page> {
  const other = await page.context().newPage();
  await other.goto("/");
  await upToDate(other);
  return other;
}

test(
  "turns an Inbox task into a note, which opens in its notebook, and another device sees it",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    test.setTimeout(bundleBuildTimeout + 90_000);
    await signIn(page);
    await upToDate(page);
    await openSpace(page, "Inbox");
    const title = await addTask(page, `Gift ideas ${Date.now()}`);
    await openTaskDetails(page, title);
    await pickTaskWhen(page, await todayInBrowser(page), "09:00");
    await page.getByRole("button", { name: "Save" }).click();
    await saved(page);

    await page.getByRole("button", { name: "Turn into an event" }).click();
    await page.getByRole("button", { name: "Keep it as a task" }).click();
    await expect(page.getByRole("button", { name: "Turn it into an event" })).toBeHidden();
    await page.getByRole("button", { name: "Turn into a note" }).click();
    await page.getByRole("button", { name: "Keep it as a task" }).click();
    await expect(page.getByRole("button", { name: "Turn it into a note" })).toBeHidden();

    await page.getByRole("button", { name: "Turn into a note" }).click();
    await expect(whatChanges(page)).toContainText(
      "Its date and time are cleared, since notes have no date.",
    );
    await expect(whatChanges(page)).toContainText("It comes off the calendar.");
    await page.getByRole("button", { name: "Turn it into a note" }).scrollIntoViewIfNeeded();
    await saveScreenshot(page, testInfo, "turn-into-note");
    await page.getByRole("button", { name: "Turn it into a note" }).click();

    await expect(notePage(page, title, 1)).toBeVisible();
    await saved(page);
    await saveScreenshot(page, testInfo, "turned-into-note");
    const other = await anotherDevice(page);
    await openSpace(other, "Inbox");
    await expectOnAnotherDevice(taskRow(other, title)).toBeHidden();
    await openNotebookOf(other, "Inbox");
    await expectOnAnotherDevice(freshPage(other)).toBeVisible();
    await expect(noteMenu(other)).toBeDisabled();
    await other.getByRole("button", { name: "Previous page" }).first().click();
    await expect(notePage(other, title, 1)).toBeVisible();
  },
);

test(
  "turns tasks into events in a space with a Google calendar, which reach Google and another device",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    test.setTimeout(bundleBuildTimeout + 180_000);
    const email = member;
    await signIn(page, email);
    await upToDate(page);
    await connectAtFakeGoogle(page, /^Continue as /);
    const stamp = Date.now();
    const today = await todayInBrowser(page);
    const tomorrow = await tomorrowInBrowser(page);

    await openSpace(page, "Personal");
    const dentist = await addTask(page, `Dentist ${stamp}`);
    await openTaskDetails(page, dentist);
    await pickTaskWhen(page, tomorrow, "19:00");
    await page.getByRole("button", { name: "Save" }).click();
    await saved(page);
    await page.getByRole("button", { name: "Turn into an event" }).click();
    await expect(await dayOnMonth(page, turnQuestion(page), tomorrow)).toBeChecked();
    await expect(turnQuestion(page).getByLabel("Starts at")).toHaveValue("19:00");
    await expect(turnQuestion(page).getByLabel("Ends at")).toHaveValue("20:00");
    await expect(whatChanges(page)).toContainText("It's added to the Google calendar of Personal.");
    await page.getByRole("button", { name: "Turn it into an event" }).scrollIntoViewIfNeeded();
    await saveScreenshot(page, testInfo, "turn-into-event");
    await page.getByRole("button", { name: "Turn it into an event" }).click();
    await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(dentist);
    await expect(page.getByText("In Personal")).toBeVisible();
    await saved(page);
    await closeItem(page, dentist);
    await expect(taskRow(page, dentist)).toBeHidden();

    const bins = await addTask(page, `Bins ${stamp}`);
    await openTaskDetails(page, bins);
    await pickTaskWhen(page, tomorrow);
    await chooseRepeat(page, /^Every week on /);
    await page.getByRole("button", { name: "Save" }).click();
    await saved(page);
    await page.getByRole("button", { name: "Turn into an event" }).click();
    await expect(page.getByRole("checkbox", { name: "All day" })).toBeChecked();
    await expect(whatChanges(page)).toContainText("It stops repeating, and becomes one event.");
    await page.getByRole("button", { name: "Turn it into an event" }).click();
    await expect(page.getByText("In Personal")).toBeVisible();
    await saved(page);
    await closeItem(page, bins);

    const trip = await addTask(page, `Trip ${stamp}`);
    const packing = `Packing ${stamp}`;
    const socks = `Socks ${stamp}`;
    await openTaskDetails(page, trip);
    await page.getByLabel("New task under it").fill(packing);
    await page.getByRole("button", { name: "Add under it" }).click();
    await detailsOf(page, trip).getByRole("button", { name: "Close", exact: true }).click();
    await openFromDocument(page, trip, packing);
    await openDetails(page, packing);
    await page.getByLabel("New task under it").fill(socks);
    await page.getByRole("button", { name: "Add under it" }).click();
    await expect(await documentLine(page, packing, socks)).toBeAttached();
    await closeItem(page, packing);
    await closeItem(page, trip);
    await openFromList(page, trip);
    await openFromDocument(page, trip, packing);
    await openDetails(page, packing);
    await page.getByRole("button", { name: "Turn into an event" }).click();
    await pickOnMonth(page, turnQuestion(page), tomorrow);
    await turnQuestion(page)
      .getByRole("button", { name: /^Last day: / })
      .click();
    await expect(turnQuestion(page).getByRole("heading", { name: "Last day" })).toBeVisible();
    if (today.slice(0, 7) === tomorrow.slice(0, 7)) {
      await expect(await dayOnMonth(page, turnQuestion(page), today)).toBeDisabled();
    }
    await pickOnMonth(page, turnQuestion(page), tomorrow);
    await expect(turnQuestion(page).getByRole("heading", { name: "Last day" })).toBeHidden();
    await expect(whatChanges(page)).toContainText("The item under it stays.");
    await page.getByRole("button", { name: "Turn it into an event" }).click();
    await expect(page.getByText(`Under “${trip}”`)).toBeVisible();
    await saved(page);
    await expect(await documentLine(page, packing, socks)).toBeVisible();
    await closeItem(page, packing);
    await expect(
      itemLayer(page, trip).getByRole("button", { name: `Event: ${packing}`, exact: true }),
    ).toBeVisible();
    await closeItem(page, trip);

    await openSpace(page, "Inbox");
    const party = await addTask(page, `Party ${stamp}`);
    const cake = `Cake ${stamp}`;
    await openTaskDetails(page, party);
    await page.getByLabel("New task under it").fill(cake);
    await page.getByRole("button", { name: "Add under it" }).click();
    await expect(await documentLine(page, party, cake)).toBeAttached();
    await page.getByRole("button", { name: "Turn into an event" }).click();
    await expect(page.getByText(/the Inbox has none/)).toBeVisible();
    await page.getByRole("checkbox", { name: "In Personal" }).click();
    await expect(whatChanges(page)).toContainText("It moves to Personal.");
    await expect(whatChanges(page)).toContainText("The item under it goes with it.");
    await page.getByRole("button", { name: "Turn it into an event" }).scrollIntoViewIfNeeded();
    await saveScreenshot(page, testInfo, "turn-inbox-task-into-event");
    await page.getByRole("button", { name: "Turn it into an event" }).click();
    await expect(page.getByText("In Personal")).toBeVisible();
    await saved(page);
    await closeItem(page, party);
    await expect(taskRow(page, cake)).toBeHidden();
    await expect(taskRow(page, party)).toBeHidden();

    for (const event of await eventsOnDay(page, 0, [party])) await expect(event).toBeVisible();
    for (const event of await eventsOnDay(page, 1, [dentist, bins])) {
      await expect(event).toBeVisible();
    }
    await saveScreenshot(page, testInfo, "turned-into-events");

    const google = await page.context().newPage();
    const calendar = google.getByRole("region", { name: `Foyer · Personal (dev:${email})` });
    await expect(async () => {
      await google.goto("/auth/dev/google/calendar");
      for (const title of [dentist, bins, party]) {
        await expect(calendar).toContainText(title, { timeout: 1000 });
      }
    }).toPass({ timeout: 30_000 });
    await expect(calendar).not.toContainText("repeating");
    await google.close();

    const other = await anotherDevice(page);
    for (const event of await eventsOnDay(other, 0, [party])) {
      await expectOnAnotherDevice(event).toBeVisible();
    }
    for (const event of await eventsOnDay(other, 1, [dentist, bins])) {
      await expectOnAnotherDevice(event).toBeVisible();
    }
    await openSpace(other, "Inbox");
    await expect(taskRow(other, cake)).toBeHidden();
    await expect(taskRow(other, party)).toBeHidden();
    for (const event of await eventsOnDay(other, 0, [party])) await event.click();
    await expectOnAnotherDevice(
      itemLayer(other, party).getByRole("textbox", { name: "Task" }),
    ).toHaveValue(cake);
  },
);
