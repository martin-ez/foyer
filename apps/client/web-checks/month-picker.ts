import { expect, type Locator, type Page } from "@playwright/test";

/** The day `date`, as in 2026-12-15, on Foyer's month in `within`, which is checked once it's
 *  picked. It's there only while the date's month is shown. */
export async function dayOnMonth(page: Page, within: Locator, date: string): Promise<Locator> {
  const { day } = await namesOf(page, date);
  return within.getByRole("radio", { name: new RegExp(`^${escaped(day)}`) });
}

/** Picks `date`, as in 2026-12-15, on Foyer's month in `within`, going out to the year and into
 *  the date's month when another month is shown. */
export async function pickOnMonth(page: Page, within: Locator, date: string) {
  const picked = await shownOnMonth(page, within, date);
  await picked.click();
  await expect(picked).toBeChecked();
}

/** The day `date`, as in 2026-12-15, on Foyer's month in `within`, once it shows the date's month,
 *  going out to the year and into that month when another month is shown. */
export async function shownOnMonth(page: Page, within: Locator, date: string): Promise<Locator> {
  const { day, month, year } = await namesOf(page, date);
  const toYear = within.getByRole("button", { name: /: show the year$/ });
  const yearShown = within.getByRole("heading", { name: /^\d{4}$/ });
  await expect(toYear.or(yearShown)).toBeVisible();
  const days = within.getByRole("radiogroup", { name: month, exact: true });
  if (!(await days.isVisible())) {
    if (await toYear.isVisible()) await toYear.click();
    const shown = Number(await yearShown.textContent());
    const way = Math.sign(year - shown);
    for (let at = shown; at !== year; at += way) {
      await within.getByRole("button", { name: way > 0 ? "Next year" : "Previous year" }).click();
      await expect(within.getByRole("heading", { name: String(at + way) })).toBeVisible();
    }
    await within.getByRole("button", { name: new RegExp(`^${escaped(month)}`) }).click();
    await expect(days).toBeVisible();
  }
  return within.getByRole("radio", { name: new RegExp(`^${escaped(day)}`) });
}

/** What the month calls `date`: its day, as in "Tuesday, December 15, 2026", its month, as in
 *  "December 2026", and its year. */
function namesOf(page: Page, date: string) {
  return page.evaluate((date) => {
    const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
    const at = new Date(year, month - 1, day);
    const says = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(undefined, options).format(at);
    return {
      day: says({ weekday: "long", day: "numeric", month: "long", year: "numeric" }),
      month: says({ month: "long", year: "numeric" }),
      year,
    };
  }, date);
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
