import { expect, type Page } from "@playwright/test";
import { backToToday, layPaper, show } from "../web-checks/calendar-pages";
import { onPhone } from "../web-checks/moving";
import { housemate } from "../web-checks/sign-in";
import {
  boxOf,
  closeItem,
  dayInBrowser,
  openDetails,
  openFromList,
  stickerOf,
} from "../web-checks/tasks";
import { captureTasks, inView, openHousehold, restingBoxOf, test, untilStill } from "./motion";

const carriedTask = "Carry the shopping in";

async function onTodaysPage(page: Page) {
  await inView(page, "Calendar");
  await backToToday(page);
  await show(page, "Day");
  if (onPhone(page)) await layPaper(page, "Day page");
}

test("glides a sticker someone else carries on the day's page", async ({
  page,
  browser,
  measure,
}) => {
  await openHousehold(page);
  await inView(page, "Groceries");
  await captureTasks(page, [carriedTask]);
  await untilStill(page);
  await openFromList(page, carriedTask);
  await untilStill(page);
  await openDetails(page, carriedTask);
  await untilStill(page);
  await page.getByLabel("Date", { exact: true }).fill((await dayInBrowser(page, 0)).date);
  await page.getByLabel("Time", { exact: true }).fill("09:00");
  await page.getByRole("button", { name: "Save" }).click();
  await untilStill(page);
  await closeItem(page, carriedTask);
  await onTodaysPage(page);
  const other = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const sam = await other.newPage();
  await openHousehold(sam, housemate);
  await onTodaysPage(sam);
  await expect(page.getByLabel(/ is on this page$/)).toBeVisible();

  const watched = stickerOf(page, carriedTask);
  const carried = stickerOf(sam, carriedTask);
  let down = false;
  let from = { x: 0, y: 0 };
  let before = 0;
  await measure("glides a sticker someone else carries", {
    prepare: async () => {
      await untilStill(sam);
      down = !down;
      const box = await boxOf(carried);
      from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      before = (await restingBoxOf(page, watched)).y;
    },
    act: async () => {
      await sam.mouse.move(from.x, from.y);
      await sam.mouse.down();
      for (let step = 1; step <= 20; step++) {
        await sam.waitForTimeout(50);
        await sam.mouse.move(from.x, from.y + (down ? 6 : -6) * step);
      }
      await sam.mouse.up();
    },
    arrived: async () => {
      const after = (await boxOf(watched)).y;
      if (down) expect(after).toBeGreaterThan(before + 60);
      else expect(after).toBeLessThan(before - 60);
    },
  });
  await other.close();
});
