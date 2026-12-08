import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { showUpcomingEvents } from "./calendar-pages";
import { connectAtFakeGoogle, memberOfItsOwn } from "./google-calendar";
import { saveScreenshot } from "./screenshot";
import { eventNestingMembers, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  askWhereToMove,
  bundleBuildTimeout,
  closeItem,
  createSpaceOfItsOwn,
  itemLayer,
  openDetails,
  openSpace,
  openTaskDetails,
  taskRow,
} from "./tasks";

function titleField(page: Page) {
  return page.getByRole("textbox", { name: "Title", exact: true });
}

function eventSticker(page: Page, title: string) {
  return page.getByRole("button", { name: `Event: ${title}` });
}

async function addEventTomorrow(page: Page, title: string, space: string) {
  await showUpcomingEvents(page);
  await page.getByRole("button", { name: "New event" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("checkbox", { name: "All day" }).click();
  const tomorrow = await page.evaluate(() => {
    const day = new Date();
    day.setDate(day.getDate() + 1);
    const two = (value: number) => String(value).padStart(2, "0");
    return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
  });
  await page.getByLabel("First day").fill(tomorrow);
  await page.getByLabel("Last day").fill(tomorrow);
  await page.getByRole("checkbox", { name: `In ${space}` }).click();
  await page.getByRole("button", { name: "Add event" }).click();
  await expect(eventSticker(page, title).first()).toBeVisible();
}

test(
  "puts an event under a task, shows it on the task's page and list, offers the task only spaces with a Google calendar, and takes it out",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    test.setTimeout(bundleBuildTimeout + 120_000);
    await signIn(page, memberOfItsOwn(eventNestingMembers, testInfo));
    await upToDate(page);
    await connectAtFakeGoogle(page, /^Continue as /);
    const stamp = Date.now();
    await openSpace(page, "Personal");
    const party = await addTask(page, `Party ${stamp}`);
    await taskRow(page, party).click();
    let moving = await askWhereToMove(page, party);
    await expect(moving.getByRole("button", { name: "Move to Inbox" })).toBeVisible();
    await moving.getByRole("button", { name: "Close", exact: true }).click();
    await closeItem(page, party);
    const dinner = `Dinner ${Date.now()}`;
    await addEventTomorrow(page, dinner, "Personal");

    await page
      .getByRole("list", { name: "Upcoming events" })
      .getByLabel(`Event: ${dinner}`)
      .click();
    await openDetails(page, dinner);
    await page.getByLabel("Put it under a task").fill(party);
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
    await page.getByLabel("Put it under another task").fill(String(stamp));
    await expect(
      page.getByRole("button", { name: `Put under “${weeding}” in ${garden}` }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: `Put under “${errand}” in the Inbox` }),
    ).toBeHidden();
    await saveScreenshot(page, testInfo, "task-holding-event-offers");
    await page.getByLabel("Put it under another task").fill("");
    await closeItem(page, party);
    await taskRow(page, party).click();
    moving = await askWhereToMove(page, party);
    await expect(moving.getByRole("button", { name: `Move to ${garden}` })).toBeVisible();
    await expect(moving.getByRole("button", { name: "Move to Inbox" })).toBeHidden();
    await moving.getByRole("button", { name: "Close", exact: true }).click();
    await closeItem(page, party);

    await openSpace(page, "Personal");
    await taskRow(page, party).click();
    await expect(itemLayer(page, party)).toBeVisible();
    await expect(eventSticker(page, dinner)).toBeVisible();
    await saveScreenshot(page, testInfo, "event-on-task-page");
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

    await taskRow(page, party).click();
    await eventSticker(page, dinner).click();
    await openDetails(page, dinner);
    await expect(titleField(page)).toHaveValue(dinner);
    await page.getByRole("button", { name: `Take it out of “${party}”` }).click();

    await expect(page.getByText(`Under “${party}”`)).toBeHidden();
    await saved(page);
    await closeItem(page, dinner);
    await expect(eventSticker(page, dinner)).toBeHidden();
    await closeItem(page, party);
    await expect(list.getByRole("button", { name: `Event: ${dinner}` })).toBeHidden();
    await showUpcomingEvents(page);
    await expect(
      page.getByRole("list", { name: "Upcoming events" }).getByLabel(`Event: ${dinner}`),
    ).toBeVisible();
  },
);
