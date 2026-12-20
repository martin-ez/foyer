import { expect, type Locator, type Page } from "@playwright/test";
import { onPhone, openCard, pullPaperOff } from "./moving";
import { blankSticker, stickList } from "./notes";
import { describeDayInBrowser, describeWeekInBrowser } from "./pages";
import { boxOf } from "./tasks";

/** Shows the Calendar's day, week or month, through its switch on a wide screen. On a phone, the
 *  week or the month is laid over the day's list from the pile, and Day puts it back. */
export async function show(page: Page, span: "Day" | "Week" | "Month") {
  if (!onPhone(page)) {
    await page.getByRole("radio", { name: span }).click();
  } else if (span === "Day") {
    await putPaperBack(page);
  } else {
    await layPaper(page, span);
  }
}

/** The pile of papers in the corner of the Calendar on a phone, named by the papers in it, such as
 *  "Day page, week and month". */
export function paperPile(page: Page): Locator {
  return page.getByRole("button", { name: /^(Day page|Week)(, week)? and (week|month)$/ });
}

/** Lays a paper over the Calendar's list on a phone, by tapping the pile and then its card, unless
 *  it lies there already. */
export async function layPaper(page: Page, paper: "Day page" | "Week" | "Month") {
  const pile = paperPile(page);
  await expect(pile).toBeVisible();
  const inPile = ((await pile.getAttribute("aria-label")) ?? "").toLowerCase();
  if (!inPile.includes(paper.toLowerCase())) return;
  await pile.click();
  await page.getByRole("button", { name: new RegExp(`^${paper}, `) }).click();
  await expect(paperPile(page)).not.toHaveAttribute("aria-label", new RegExp(paper, "i"));
}

/** Puts the paper lying over the Calendar's list on a phone back in the pile, by pulling it off,
 *  unless the list lies alone. */
export async function putPaperBack(page: Page) {
  const pile = paperPile(page);
  await expect(pile).toBeVisible();
  if ((await pile.getAttribute("aria-label")) === allPapers) return;
  await pullPaperOff(page);
  await expect(pile).toHaveAttribute("aria-label", allPapers);
}

const allPapers = "Day page, week and month";

/** Brings the Calendar back to today's day, week or month, through its Today button, which it
 *  shows only away from today. */
export async function backToToday(page: Page) {
  const today = page.getByRole("button", { name: "Today", exact: true });
  if (await today.isVisible()) await today.click();
  await expect(today).toBeHidden();
}

/** Opens the Calendar on today's day, as Foyer opens: through its card, on Day, and back to today
 *  if it was left on another day. */
export async function openToday(page: Page) {
  await openCard(page, "Calendar");
  await show(page, "Day");
  await backToToday(page);
}

/** Opens the page of the day `days` days from today, through the Calendar's day, laid over the
 *  day's list on a phone, and gives it. */
export async function openDayFromToday(page: Page, days: number): Promise<Locator> {
  await openToday(page);
  for (let step = 0; step < days; step += 1) {
    await page.getByRole("button", { name: "Next day" }).click();
  }
  if (onPhone(page)) await layPaper(page, "Day page");
  return dayPage(page, await describeDayInBrowser(page, days));
}

/** The day, counted from today, of an event captured now, which starts at the next whole hour,
 *  by the browser's clock: tomorrow after 23:00. */
export function capturedEventDay(page: Page): Promise<number> {
  return page.evaluate(() => (new Date().getHours() >= 23 ? 1 : 0));
}

/** Opens the week page `weeks` weeks from this one, and gives it once it has come into its place,
 *  since a week coming in lies still off the screen until it's drawn, and only then slides in. */
export async function openWeek(page: Page, weeks: number): Promise<Locator> {
  await show(page, "Week");
  await backToToday(page);
  for (let step = 0; step < weeks; step += 1) {
    await page.getByRole("button", { name: "Next week", exact: true }).click();
  }
  const week = page.getByLabel(await describeWeekInBrowser(page, weeks), { exact: true });
  await expect(week).toBeInViewport();
  await restingBoxOf(page, week);
  return week;
}

/** A weekday of the week `weeks` weeks from this one, counted from Monday as 0, as the app
 *  describes it, such as "Wednesday, December 9, 2026". */
export function describeWeekday(page: Page, weeks: number, weekday: number): Promise<string> {
  return page.evaluate(
    ([ahead, day]) => {
      const now = new Date();
      const monday = now.getDate() - ((now.getDay() + 6) % 7);
      const date = new Date(now.getFullYear(), now.getMonth(), monday + 7 * ahead + day);
      const format = { weekday: "long", day: "numeric", month: "long", year: "numeric" } as const;
      return new Intl.DateTimeFormat(undefined, format).format(date);
    },
    [weeks, weekday] as const,
  );
}

/** The month of a weekday of the week `weeks` weeks from this one, counted from Monday as 0, as the
 *  app names its month page, such as "December 2026". */
export function describeMonthOfWeekday(
  page: Page,
  weeks: number,
  weekday: number,
): Promise<string> {
  return page.evaluate(
    ([ahead, day]) => {
      const now = new Date();
      const monday = now.getDate() - ((now.getDay() + 6) % 7);
      const date = new Date(now.getFullYear(), now.getMonth(), monday + 7 * ahead + day);
      return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(date);
    },
    [weeks, weekday] as const,
  );
}

/** A day's column on a week page, or the day picked on a month page: the button with its name and
 *  number at the top of it, which opens the day's page. */
export function dayLabel(page: Page, day: string): Locator {
  return page.getByRole("button", { name: `Open ${day}` });
}

/** Taps an empty spot in a day's column on a week page, `down` times its label's height below
 *  its label, up to about 12 on the page, and `across` of the way along it, a third unless told.
 *  Waits for a page sliding in to come to rest. */
export async function tapInDay(page: Page, day: string, down: number, across = 1 / 3) {
  await columnInView(page, day);
  const label = await restingBoxOf(page, dayLabel(page, day));
  await page.mouse.click(label.x + label.width * across, label.y + label.height * (1 + down));
}

/** Brings a day's column on a week page into view, by moving the page sideways with the wheel,
 *  since a phone shows only a few of a week's columns at a time, from the day of its list. */
export async function columnInView(page: Page, day: string) {
  if (!onPhone(page)) return;
  const label = dayLabel(page, day);
  const width = page.viewportSize()?.width ?? 0;
  for (let tries = 0; tries < 3; tries += 1) {
    const box = await restingBoxOf(page, label);
    if (box.x >= besideTheHours && box.x + box.width <= width) return;
    await page.mouse.move(width / 2, box.y + box.height * 2);
    await wheelSideways(page, box.x - besideTheHours);
  }
  throw new Error(`The column of ${day} doesn't come into view.`);
}

const besideTheHours = 48;

/** Turns the wheel to move what's under the mouse `points` sideways. Chromium divides a wheel's
 *  distance by the emulated screen's pixel ratio, 3 on a phone, so it's turned that much further. */
export async function wheelSideways(page: Page, points: number) {
  const pixelRatio = await page.evaluate(() => window.devicePixelRatio);
  await page.mouse.wheel(points * pixelRatio, 0);
}

/** Where `locator` lies once it shows and has stopped moving, as a page sliding or growing into
 *  place comes to rest. It isn't still while it's unseen or has no box, as a page can be just
 *  before it grows into place. */
export async function restingBoxOf(page: Page, locator: Locator) {
  const seen = { last: "" };
  await expect
    .poll(async () => {
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      const box = (await shows(locator)) ? await locator.boundingBox() : null;
      const now = box ? JSON.stringify(box) : "";
      const still = now !== "" && now === seen.last;
      seen.last = now;
      return still;
    })
    .toBe(true);
  return boxOf(locator);
}

function shows(locator: Locator): Promise<boolean> {
  return locator.evaluate((element) =>
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
  );
}

/** Whether a sticker sits in a day's column on a week page. */
export async function isInColumn(page: Page, sticker: Locator, day: string): Promise<boolean> {
  await columnInView(page, day);
  const label = await restingBoxOf(page, dayLabel(page, day));
  const box = await boxOf(sticker);
  const middle = box.x + box.width / 2;
  return middle > label.x && middle < label.x + label.width;
}

/** Opens the page of a weekday of the week `weeks` weeks from this one, counted from Monday as 0,
 *  from any view, through the Calendar, and gives it. */
export async function openWeekdayPage(
  page: Page,
  weeks: number,
  weekday: number,
): Promise<Locator> {
  await openCard(page, "Calendar");
  return dayPage(page, await openDayInWeek(page, weeks, weekday));
}

/** A weekday of the week `weeks` weeks from this one, counted from Monday as 0, as an ISO date,
 *  such as "2026-12-09", by the browser's clock. */
export function weekdayDateInBrowser(page: Page, weeks: number, weekday: number): Promise<string> {
  return page.evaluate(
    ([ahead, day]) => {
      const date = new Date();
      date.setDate(date.getDate() - ((date.getDay() + 6) % 7) + 7 * ahead + day);
      const two = (value: number) => String(value).padStart(2, "0");
      return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
    },
    [weeks, weekday] as const,
  );
}

/** Opens the page of a weekday of the week `weeks` weeks from this one, counted from Monday as 0,
 *  and returns the day as the app describes it. On a phone, the day's list comes back, and its page
 *  is laid over it. */
export async function openDayInWeek(page: Page, weeks: number, weekday: number): Promise<string> {
  await openWeek(page, weeks);
  const day = await describeWeekday(page, weeks, weekday);
  await columnInView(page, day);
  await dayLabel(page, day).click();
  if (onPhone(page)) await layPaper(page, "Day page");
  return day;
}

/** A day of the month `months` months from this one, by the browser's clock and time zone, as the
 *  app describes it, such as "Monday, November 15, 2027". */
export function describeDayOfMonth(page: Page, months: number, day: number): Promise<string> {
  return page.evaluate(
    ([ahead, of]) => {
      const now = new Date();
      const date = new Date(now.getFullYear(), now.getMonth() + ahead, of);
      const format = { weekday: "long", day: "numeric", month: "long", year: "numeric" } as const;
      return new Intl.DateTimeFormat(undefined, format).format(date);
    },
    [months, day] as const,
  );
}

/** Opens the page of a day of the month `months` months from this one, through the month pages,
 *  and returns the day as the app describes it. On a phone, the day's list comes back, and its page
 *  is laid over it. */
export async function openDayInMonth(page: Page, months: number, day: number): Promise<string> {
  await show(page, "Month");
  await backToToday(page);
  for (let step = 0; step < months; step += 1) {
    await page.getByRole("button", { name: "Next month" }).click();
  }
  const name = await describeDayOfMonth(page, months, day);
  await pickDayInMonth(page, name);
  await dayLabel(page, name).click();
  if (onPhone(page)) await layPaper(page, "Day page");
  return name;
}

/** Picks a day of the month page shown, which then shows its page under the month on a phone and
 *  beside it on a desktop, unless it is picked already. */
export async function pickDayInMonth(page: Page, day: string) {
  const pick = page.getByRole("button", { name: `Pick ${day}` });
  await expect(pick.or(dayLabel(page, day))).toBeVisible();
  if (await pick.isVisible()) await pick.click();
  await expect(dayLabel(page, day)).toBeVisible();
}

/** The open day page, which holds what's on it. */
export function dayPage(page: Page, day: string): Locator {
  return page.getByLabel(day, { exact: true });
}

/** A time of day, in minutes after midnight, as the app prints it, such as "9:00 AM" in American
 *  English. */
export function describeTimeInBrowser(page: Page, minutes: number): Promise<string> {
  return page.evaluate((after) => {
    const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
    return clock.format(new Date(2000, 0, 1, 0, after));
  }, minutes);
}

/** A whole hour, in minutes after midnight, as the app prints it beside a day, such as "9 AM" in
 *  American English and "9" in British English. */
export function describeHourInBrowser(page: Page, minutes: number): Promise<string> {
  return page.evaluate((after) => {
    const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric" });
    const parts = clock.formatToParts(new Date(2000, 0, 1, 0, after));
    const hour = Number(parts.find(({ type }) => type === "hour")?.value);
    const half = parts.find(({ type }) => type === "dayPeriod")?.value;
    return half ? `${hour} ${half}` : String(hour);
  }, minutes);
}

/** Where a whole hour's line, in minutes after midnight, crosses the left edge of a day page's
 *  timeline, on the screen: level with the hour printed beside the page, just right of it, once a
 *  page growing into place has come to rest. */
export async function hourOnTimeline(page: Page, day: string, minutes: number) {
  const name = await describeHourInBrowser(page, minutes);
  const hour = await restingBoxOf(page, dayPage(page, day).getByText(name, { exact: true }));
  return { x: hour.x + hour.width, y: hour.y + hour.height / 2 };
}

/** Taps an empty spot on a day page's timeline at a whole hour, in its left column, then waits
 *  out the double tap it could have begun. */
export async function tapOnTimeline(page: Page, day: string, minutes: number) {
  const hour = await hourOnTimeline(page, day, minutes);
  await page.mouse.click(hour.x + tapIntoLeftColumn, hour.y);
  await page.waitForTimeout(600);
}

/** Double-taps an empty spot on a day page's timeline at a whole hour, in its left column, a
 *  little right of the page's edge, which sticks a blank sticker there. */
export async function doubleTapOnTimeline(page: Page, day: string, minutes: number) {
  const hour = await hourOnTimeline(page, day, minutes);
  await page.mouse.dblclick(hour.x + tapIntoLeftColumn, hour.y);
  await expect(blankSticker(page)).toBeFocused();
}

/** Types `words` on the blank sticker on the open page and picks `choice` from the list under
 *  it, such as a task's title or "New task “…”". */
export async function stickWith(page: Page, words: string, choice: string) {
  await blankSticker(page).pressSequentially(words);
  await stickList(page).getByRole("menuitem", { name: choice, exact: true }).click();
  await expect(blankSticker(page)).toHaveCount(0);
}

const tapIntoLeftColumn = 40;

/** How far down the screen a sticker has to move for its top to reach a whole hour's line on a day
 *  page's timeline. */
export async function toHour(page: Page, day: string, sticker: Locator, minutes: number) {
  const hour = await hourOnTimeline(page, day, minutes);
  return hour.y - (await boxOf(sticker)).y;
}

/** How far down the screen a sticker has to move to sit in a day page's head, above its timeline,
 *  where a task has no time and an event lasts all day: its top two hours above 07:00. */
export async function toHead(page: Page, day: string, sticker: Locator) {
  const seven = await hourOnTimeline(page, day, 7 * 60);
  const eight = await hourOnTimeline(page, day, 8 * 60);
  return seven.y - 2 * (eight.y - seven.y) - (await boxOf(sticker)).y;
}
