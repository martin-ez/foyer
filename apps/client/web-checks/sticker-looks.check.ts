import { expect, type Locator, type Page, test } from "@playwright/test";
import { connectAtFakeGoogle, memberOfItsOwn, readGoogleNow } from "./google-calendar";
import { saveScreenshot } from "./screenshot";
import { signIn, stickerMembers } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  openSpace,
  openSpaceOfItsOwn,
  stickerOf,
  taskRow,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

function dayInBrowser(
  page: Page,
  days: number,
): Promise<{ date: string; said: string; dayAndMonth: string }> {
  return page.evaluate((offset) => {
    const now = new Date();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const two = (value: number) => String(value).padStart(2, "0");
    const format = { weekday: "short", day: "numeric", month: "short" } as const;
    return {
      date: `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`,
      said: new Intl.DateTimeFormat(undefined, format).format(day),
      dayAndMonth: new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(
        day,
      ),
    };
  }, days);
}

async function zoomInOn(page: Page, sticker: Locator) {
  const box = await boxOf(sticker);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down("Control");
  for (let step = 0; step < 10; step++) await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  let last = 0;
  await expect
    .poll(async () => {
      const { width } = await boxOf(sticker);
      const still = width === last;
      last = width;
      return still && width > box.width * 2.5;
    })
    .toBe(true);
}

test("draws a task's sticker with its tick, its title and its date under it, ticks it, and lifts it while it's dragged", async ({
  page,
}, testInfo) => {
  await openSpaceOfItsOwn(page);
  const later = await dayInBrowser(page, 3);
  const house = await addTask(page, `House jobs ${Date.now()}`);
  const plumber = `Call the plumber ${Date.now()}`;
  const bins = `Bins out ${Date.now()}`;
  const boiler = `Book the boiler service before the cold weather comes ${Date.now()}`;
  await taskRow(page, house).click();
  for (const title of [plumber, bins, boiler]) {
    await page.getByLabel("New task under it").fill(title);
    await page.getByRole("button", { name: "Add under it" }).click();
    await expect(stickerOf(page, title)).toBeVisible();
  }
  await stickerOf(page, plumber).click();
  await page.getByLabel("Date").fill(later.date);
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await taskRow(page, house).click();

  await page.getByRole("checkbox", { name: `Done: ${bins}` }).click();

  await expect(stickerOf(page, plumber)).toContainText(later.said);
  await expect(page.getByRole("checkbox", { name: `Done: ${bins}` })).toBeChecked();
  await expect(stickerOf(page, boiler)).toBeVisible();
  await saved(page);
  await saveScreenshot(page, testInfo, "task-sticker-looks");

  const held = await boxOf(stickerOf(page, plumber));
  await page.mouse.move(held.x + held.width / 2, held.y + held.height / 2);
  await page.mouse.down();
  await page.mouse.move(held.x + held.width / 2 + 40, held.y + held.height / 2 + 60, { steps: 6 });
  await saveScreenshot(page, testInfo, "lifted-sticker");
  await page.mouse.up();
  await saved(page);
});

test("draws an event's sticker as a ticket, saying it's all day with its days", async ({
  page,
}, testInfo) => {
  const email = memberOfItsOwn(stickerMembers, testInfo);
  const away = `Ana away ${Date.now()}`;
  await signIn(page, email);
  await upToDate(page);
  await connectAtFakeGoogle(page, /^Continue as /);
  const [first, last] = [await dayInBrowser(page, 3), await dayInBrowser(page, 5)];
  const dayAfterLast = await dayInBrowser(page, 6);
  const google = await page.context().newPage();
  const calendar = google.getByRole("region", { name: `Foyer · Personal (dev:${email})` });
  await expect(async () => {
    await google.goto("/auth/dev/google/calendar");
    await expect(calendar).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await calendar.getByLabel("Title", { exact: true }).fill(away);
  await calendar.getByLabel("Starts").fill(first.date);
  await calendar.getByLabel("Ends").fill(dayAfterLast.date);
  await calendar.getByRole("button", { name: "Add event" }).click();
  await google.close();
  await readGoogleNow(page);
  await openSpace(page, "Personal");
  const plan = await addTask(page, `Plan the week ${Date.now()}`);
  await taskRow(page, plan).click();

  await page.getByRole("button", { name: "Stick something here" }).click();
  await page.getByLabel("Find something to stick here").fill(away);
  await page.getByRole("button", { name: `Stick event “${away}”` }).click();
  await page
    .getByRole("dialog", { name: "Stick on this page" })
    .getByRole("button", { name: "Close" })
    .click();

  const ticket = page.getByRole("button", { name: `Event: ${away}` });
  await expect(ticket).toContainText(`All day · ${first.dayAndMonth} – ${last.dayAndMonth}`);
  await saved(page);
  await zoomInOn(page, ticket);
  await saveScreenshot(page, testInfo, "event-sticker");
});
