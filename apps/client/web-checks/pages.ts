import { expect, type Locator, type Page } from "@playwright/test";

/** Leaves Foyer and opens it again, as going to another window and coming back to it does. */
export async function openFoyerAgain(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
  });
}

/** The day `days` days from today, by the browser's clock and time zone, as the app describes it,
 *  such as "Tuesday, November 17, 2026" in American English. */
export function describeDayInBrowser(page: Page, days: number): Promise<string> {
  return page.evaluate((offset) => {
    const now = new Date();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const format = { weekday: "long", day: "numeric", month: "long", year: "numeric" } as const;
    return new Intl.DateTimeFormat(undefined, format).format(day);
  }, days);
}

/** The month `months` months from this one, by the browser's clock and time zone, as the app
 *  describes it, such as "November 2026" in American English. */
export function describeMonthInBrowser(page: Page, months: number): Promise<string> {
  return page.evaluate((offset) => {
    const now = new Date();
    const month = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(month);
  }, months);
}

/** The week `weeks` weeks from this one, from its Monday to its Sunday, by the browser's clock and
 *  time zone, as the app describes it, such as "November 16, 2026 – November 22, 2026". */
export function describeWeekInBrowser(page: Page, weeks: number): Promise<string> {
  return page.evaluate((offset) => {
    const now = new Date();
    const fromMonday = (now.getDay() + 6) % 7;
    const monday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - fromMonday + 7 * offset,
    );
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    const format = new Intl.DateTimeFormat(undefined, {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    return `${format.format(monday)} – ${format.format(sunday)}`;
  }, weeks);
}

/** The Calendar's title for the day `days` days from today, by the browser's clock and time zone,
 *  as the app names it: Today, Yesterday or Tomorrow, and any other day by its weekday and number,
 *  such as "Tuesday 17". */
export function dayTitleInBrowser(page: Page, days: number): Promise<string> {
  return page.evaluate((offset) => {
    const near = new Map([
      [-1, "Yesterday"],
      [0, "Today"],
      [1, "Tomorrow"],
    ]).get(offset);
    if (near) return near;
    const now = new Date();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const parts = new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      day: "numeric",
    }).formatToParts(day);
    const part = (type: string) => parts.find((found) => found.type === type)?.value;
    return `${part("weekday")} ${part("day")}`;
  }, days);
}

/** The menu that holds a page's tools behind one picture within `where`, as on a phone. */
export function pageToolsMenu(where: Page | Locator): Locator {
  return where.getByRole("button", { name: /^This page: / });
}

/** Chooses the page tool `name`, such as "Add text" or "Stick something here", within `where`:
 *  from the menu that holds the page's tools where it has one, as on a phone, and otherwise from
 *  its own button. */
export async function choosePageTool(where: Page | Locator, name: string) {
  const menu = pageToolsMenu(where);
  const tool = where.getByRole("button", { name, exact: true });
  await expect(menu.or(tool).first()).toBeVisible();
  if (await menu.isVisible()) {
    await menu.click();
    await where.getByRole("menuitem", { name, exact: true }).click();
  } else {
    await tool.click();
  }
}
