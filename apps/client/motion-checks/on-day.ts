import { expect, type Page } from "@playwright/test";
import { titleOf } from "../web-checks/app";

const kept = "motion-checks-day";

/** Has the page open on `day`, such as "2026-12-31", with a clock that runs as the computer's does.
 *  Playwright's own clock would draw the frames by its timers, which leaves none to measure. */
export async function startOnDay(page: Page, day: string) {
  await page.addInitScript(
    ([name, first]) => {
      const start = `${sessionStorage.getItem(name) ?? first}T10:00:00`;
      const later = new Date(start).getTime() - Date.now();
      const now = Date.now.bind(Date);
      window.Date = class extends Date {
        constructor(...given: [] | [number]) {
          super(...((given.length === 0 ? [now() + later] : given) as [number]));
        }
        static override now() {
          return now() + later;
        }
      } as DateConstructor;
    },
    [kept, day] as const,
  );
}

/** Opens Foyer again, on Today, on another day than the one the page started on. */
export async function openOnDay(page: Page, day: string) {
  await page.evaluate(([name, next]) => sessionStorage.setItem(name, next), [kept, day] as const);
  await page.goto("/");
  await expect(titleOf(page, "Today")).toBeVisible();
}
