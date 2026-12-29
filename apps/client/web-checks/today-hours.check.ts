import { expect, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  closeMenuOf,
  goTo,
  middleOf,
  openApp,
  reopenWithTextOf,
  rowOf,
  titleOf,
  untilNothingMoves,
} from "./app";
import { onlyPhone } from "./browser";
import { timeZoneAt } from "./days";
import { holdingFingerOn, type Place } from "./fingers";
import { saveScreenshot } from "./screenshot";

const hourTall = 44;
const firstHour = 7;
const evening = 21;

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await openApp(page);
});

test.describe("in the morning", () => {
  test.use({ timezoneId: timeZoneAt(10) });

  test(
    "a phone's Today goes from its list to its hours by its switch or a swipe, and stays as left",
    { tag: onlyPhone },
    async ({ page }, testInfo) => {
      const books = rowOf(page, "Take back the library books");
      await saveScreenshot(page, testInfo, "today-list");
      await show(page, "Hours");
      await expect(books).toBeHidden();
      await expect(titleOf(page, "Today")).toBeInViewport();
      await saveScreenshot(page, testInfo, "today-hours");

      const free = await pointAtHour(page, 14.2);
      await page.touchscreen.tap(free.x, free.y);
      await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
      await page.keyboard.type("Dentist");
      await page.keyboard.press("Enter");
      await rowOf(page, "Dentist, 14:00 to 15:00").tap();
      await expect(titleOf(page, "Dentist")).toBeVisible();
      await page.goBack();
      await expect(hoursOf(page)).toBeVisible();
      await goTo(page, "Inbox");
      await goTo(page, "Today");
      await expect(hoursOf(page)).toBeVisible();
      await untilNothingMoves(page);

      const finger = await holdingFingerOn(page);
      const { width = 0, height = 0 } = page.viewportSize() ?? {};
      const [left, right] = [60, width - 60].map((x) => ({ x, y: height / 2 })) as [Place, Place];
      const swipe = async (from: Place, to: Place) => {
        await finger.press(from);
        await finger.slideTo(to);
        await finger.lift();
        await untilNothingMoves(page);
      };
      await swipe(right, left);
      await expect(hoursOf(page)).toBeVisible();
      await swipe(left, right);
      await expect(books).toBeVisible();
      await expect(rowOf(page, "Dentist")).toBeVisible();
      await swipe(right, left);
      await expectChosen(page, "Hours");
      await swipe({ x: 4, y: height / 2 }, right);
      await expect(closeMenuOf(page)).toBeVisible();
    },
  );

  test(
    "a task held over Hours on a phone opens them, and gets the time it's let go at",
    { tag: onlyPhone },
    async ({ page }, testInfo) => {
      const finger = await holdingFingerOn(page);
      const [plumber, goose, books] = [
        "Pay the plumber",
        "Order the goose",
        "Take back the library books",
      ];
      const topOfPage = { x: 120, y: 8 };
      const spaces = page.getByRole("group", { name: "Move to a space" });
      const carryToHours = async (name: string) => {
        const row = rowOf(page, name);
        await row.scrollIntoViewIfNeeded();
        await finger.hold(await middleOf(row), name);
        await expect(spaces).toBeVisible();
        await finger.slideTo(topOfPage);
        await expect(choiceOf(page, "Hours")).toBeInViewport({ ratio: 1 });
        await untilNothingMoves(page);
        await finger.slideTo(await middleOf(choiceOf(page, "Hours")));
        await expect(hoursOf(page)).toBeVisible();
        await expect(spaces).toBeHidden();
        await untilNothingMoves(page);
      };

      await carryToHours(plumber);
      await finger.slideTo(await pointAtHour(page, 14.5));
      await saveScreenshot(page, testInfo, "today-held-over-hours");
      await finger.lift();
      await expect(rowOf(page, `${plumber}, 14:30 to 15:30`)).toBeVisible();

      await page.getByRole("button", { name: /^\d+ to do$/ }).tap();
      await saveScreenshot(page, testInfo, "today-hours-to-do");
      await finger.hold(await middleOf(rowOf(page, books)), books);
      await finger.slideTo(await pointAtHour(page, 12.5));
      await finger.lift();
      await expect(rowOf(page, `${books}, 12:30 to 13:30`)).toBeVisible();

      await show(page, "List");
      for (const time of ["12:30", "14:30"]) {
        await expect(page.getByText(time, { exact: true })).toBeInViewport();
      }

      await carryToHours(goose);
      await finger.slideTo(await middleOf(titleOf(page, "Today")));
      await finger.lift();
      await untilNothingMoves(page);
      await expect(rowOf(page, goose)).toBeHidden();
    },
  );
});

test("large text leaves room on a phone's Today for its switch", { tag: onlyPhone }, async ({
  page,
}) => {
  await reopenWithTextOf(page, 32, "Today");
  for (const name of ["List", "Hours"] as const) {
    await expect(choiceOf(page, name)).toBeInViewport({ ratio: 1 });
  }
  await show(page, "Hours");
  await expect(hoursOf(page)).toBeVisible();
  await show(page, "List");
  await expect(rowOf(page, "Take back the library books")).toBeVisible();
});

test.describe("in the evening", () => {
  test.use({ timezoneId: timeZoneAt(evening) });

  test("a phone's hours of Today open with now in view, and its list from the top", {
    tag: onlyPhone,
  }, async ({ page }) => {
    await show(page, "Hours");
    const now = await pointAtHour(page, evening + 0.5);
    expect(now.y).toBeLessThan(page.viewportSize()?.height ?? 0);
    await expect(titleOf(page, "Today")).not.toBeInViewport();
    await page.getByRole("button", { name: "List", exact: true }).scrollIntoViewIfNeeded();
    await show(page, "List");
    await expect(titleOf(page, "Today")).toBeInViewport();
  });
});

type Shows = "List" | "Hours";

const choiceOf = (page: Page, name: Shows) => page.getByRole("button", { name, exact: true });
const hoursOf = (page: Page) => page.getByRole("button", { name: "Add something at an hour" });

async function expectChosen(page: Page, name: Shows) {
  await expect(choiceOf(page, name)).toHaveAttribute("aria-pressed", "true");
}

async function show(page: Page, name: Shows) {
  await choiceOf(page, name).tap();
  await expectChosen(page, name);
  await untilNothingMoves(page);
}

async function pointAtHour(page: Page, hour: number): Promise<Place> {
  const box = await hoursOf(page).boundingBox();
  if (!box) throw new Error("The hours of Today aren't on the screen.");
  return { x: box.x + box.width * 0.6, y: box.y + (hour - firstHour) * hourTall + 1 };
}
