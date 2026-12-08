import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { openToday, showUpcomingEvents } from "./calendar-pages";
import { connectAtFakeGoogle, memberOfItsOwn } from "./google-calendar";
import { saveScreenshot } from "./screenshot";
import { movingMembers, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addDatedTask,
  addTask,
  boxOf,
  bundleBuildTimeout,
  closeItem,
  createSpaceOfItsOwn,
  dayInBrowser,
  itemGone,
  openDetails,
  openSpace,
  openSpaceOfItsOwn,
  sameMemberOnAnotherDevice,
  taskRow,
  todayInBrowser,
  viewTitle,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 120_000);
});

function namesIn(page: Page, list: string) {
  return page.getByRole("list", { name: list }).getByRole("listitem").allTextContents();
}

function tray(page: Page): Locator {
  return page.getByRole("group", { name: "Move to a space" });
}

function message(page: Page, said: string): Locator {
  return page.getByRole("status").filter({ hasText: said });
}

async function carryOnto(page: Page, title: string, onto: string, screenshotOver?: string) {
  let row = await boxOf(taskRow(page, title));
  await expect
    .poll(async () => {
      const was = row;
      row = await boxOf(taskRow(page, title));
      return row.x === was.x && row.y === was.y;
    })
    .toBe(true);
  const start = { x: row.x + row.width / 3, y: row.y + row.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 12, { steps: 3 });
  await expect(tray(page)).toBeVisible();
  const card = tray(page).getByRole("img", { name: new RegExp(`^${onto}, `) });
  let shelf = await boxOf(tray(page));
  await page.mouse.move(shelf.x + shelf.width / 2, shelf.y + shelf.height / 2, { steps: 10 });
  await expect
    .poll(
      async () => {
        shelf = await boxOf(tray(page));
        const box = await card.boundingBox();
        const shown = box !== null && box.x > shelf.x && box.x + box.width < shelf.x + shelf.width;
        if (!shown) await page.mouse.move(shelf.x + shelf.width - 4, shelf.y + shelf.height / 2);
        return shown;
      },
      { timeout: 60_000, intervals: [200] },
    )
    .toBe(true);
  const over = await boxOf(card);
  await page.mouse.move(over.x + over.width / 2, over.y + over.height / 2, { steps: 8 });
  if (screenshotOver) await saveScreenshot(page, test.info(), screenshotOver);
  await page.mouse.up();
}

test("moves a task to another space by dropping it on that space's card, and Undo puts it back where it was", async ({
  page,
}, testInfo) => {
  const from = await openSpaceOfItsOwn(page);
  const to = await createSpaceOfItsOwn(page);
  const first = await addTask(page, `Renew the car tax ${Date.now()}`);
  const bulbs = await addTask(page, `Light bulbs ${Date.now()}`);
  const third = await addTask(page, `Book flights ${Date.now()}`);

  await carryOnto(page, bulbs, to, "carried-over-a-space");

  await expect(message(page, `${bulbs} is in ${to}`)).toBeVisible();
  await expect(tray(page)).toBeHidden();
  await expect.poll(() => namesIn(page, from)).toEqual([first, third]);
  await itemGone(page, bulbs);
  await saveScreenshot(page, testInfo, "moved-to-a-space");

  await page.getByRole("button", { name: "Undo", exact: true }).click();

  await expect.poll(() => namesIn(page, from)).toEqual([first, bulbs, third]);
  await saved(page);

  await carryOnto(page, bulbs, to);

  await expect.poll(() => namesIn(page, from)).toEqual([first, third]);
  await saved(page);
  const other = await sameMemberOnAnotherDevice(page, to);
  await expectOnAnotherDevice.poll(() => namesIn(other, to)).toEqual([bulbs]);
  await openSpace(page, to);
  await expect.poll(() => namesIn(page, to)).toEqual([bulbs]);
});

test("moves a task from a day's list to another space, where the list still shows it", async ({
  page,
}, testInfo) => {
  await signIn(page, memberOfItsOwn(movingMembers, testInfo));
  await upToDate(page);
  const from = await createSpaceOfItsOwn(page);
  const to = await createSpaceOfItsOwn(page);
  await openSpace(page, from);
  const bins = await addDatedTask(page, await todayInBrowser(page), {
    title: `Bins out ${Date.now()}`,
  });
  await openToday(page);

  await carryOnto(page, bins, to);

  await expect(message(page, `${bins} is in ${to}`)).toBeVisible();
  await expect(
    page
      .getByRole("list", { name: "Tasks for today" })
      .getByRole("listitem")
      .filter({ hasText: bins }),
  ).toContainText(to);
});

test(
  "leaves a task holding an event where it was when it's dropped on the Inbox, which has no Google calendar, and says why",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    await signIn(page, memberOfItsOwn(movingMembers, testInfo));
    await upToDate(page);
    await connectAtFakeGoogle(page, /^Continue as /);
    await openSpace(page, "Personal");
    const party = await addTask(page, `Party ${Date.now()}`);
    const dinner = `Dinner ${Date.now()}`;
    await showUpcomingEvents(page);
    await page.getByRole("button", { name: "New event" }).click();
    await page.getByLabel("Title").fill(dinner);
    await page.getByRole("checkbox", { name: "All day" }).click();
    const { date: tomorrow } = await dayInBrowser(page, 1);
    await page.getByLabel("First day").fill(tomorrow);
    await page.getByLabel("Last day").fill(tomorrow);
    await page.getByRole("checkbox", { name: "In Personal" }).click();
    await page.getByRole("button", { name: "Add event" }).click();
    await page
      .getByRole("list", { name: "Upcoming events" })
      .getByLabel(`Event: ${dinner}`)
      .click();
    await openDetails(page, dinner);
    await page.getByLabel("Put it under a task").fill(party);
    await page.getByRole("button", { name: `Put under “${party}”` }).click();
    await closeItem(page, dinner);
    await saved(page);
    await openSpace(page, "Personal");
    await expect(viewTitle(page)).toHaveText("Personal");

    await carryOnto(page, party, "Inbox", "carried-over-a-refusing-space");

    await expect(
      message(page, "Events go in spaces with a Google calendar, and the Inbox has none."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeHidden();
    await saveScreenshot(page, testInfo, "refused-by-a-space");
    await expect
      .poll(() => namesIn(page, "Personal"))
      .toEqual(expect.arrayContaining([expect.stringContaining(party)]));
  },
);
