import { expect, type Page } from "@playwright/test";
import { menuOf, openMenu, type Point, rowOf, untilNothingMoves } from "./app";
import type { DayWords } from "./days";

/** How tall an hour is where days stand side by side, in points. */
export const hourTall = 50;

const firstHour = 7;

/** Opens the Calendar from the menu, on this week. */
export async function openCalendar(page: Page) {
  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "Calendar" }).click();
  await expect(page.getByRole("button", { name: "The week after" })).toBeVisible();
  await untilNothingMoves(page);
}

/** A point of a day's hours, a little to the right of their middle. The hours start at 7:00 on a wide
 *  week, and at `starts` elsewhere. */
export async function pointAt(
  page: Page,
  { long }: DayWords,
  hour: number,
  starts = firstHour,
): Promise<Point> {
  const hours = page.getByRole("button", { name: `Add something at an hour of ${long}` });
  const box = await hours.boundingBox();
  if (!box) throw new Error(`The hours of ${long} aren't on the screen.`);
  return { x: box.x + box.width * 0.6, y: box.y + (hour - starts) * hourTall + 1 };
}

/** A point of a day's heading above its hours, clear of what lasts several days. */
export async function headingOf(page: Page, { long }: DayWords): Promise<Point> {
  const box = await rowOf(page, long).boundingBox();
  if (!box) throw new Error(`The heading of ${long} isn't on the screen.`);
  return { x: box.x + box.width / 2, y: box.y + 14 };
}
