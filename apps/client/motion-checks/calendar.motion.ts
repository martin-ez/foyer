import { expect, type Page } from "@playwright/test";
import { calendarHoldTakes } from "../src/frame/finger";
import {
  addMadeUpPages,
  fingerOn,
  hasColumns,
  menuOf,
  openMenu,
  titleOf,
  wayBackFrom,
} from "../web-checks/app";
import { signIn } from "../web-checks/sign-in";
import { test } from "./measure";

test.beforeEach(async ({ page }) => {
  test.skip(hasColumns(page), "Only a phone has a month that opens a day's hours");
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "Calendar" }).tap();
  await expect(titleOf(page, monthName(0))).toBeVisible();
});

test("turns the month", async ({ page, measure }) => {
  const toToday = page.getByRole("button", { name: "Today", exact: true });
  const finger = await fingerOn(page);
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const middle = height / 2;

  await measure("turns the month with a swipe", {
    prepare: async () => {
      if (await toToday.isVisible()) await toToday.tap();
      await expect(titleOf(page, monthName(0))).toBeVisible();
    },
    act: async () => {
      await finger.down(width - 60, middle);
      await finger.slideTo(width / 3, middle);
      await finger.up();
    },
    arrived: () => expect(titleOf(page, monthName(1))).toBeVisible(),
  });
});

test("goes from the month to three days, and turns them", async ({ page, measure }) => {
  const show = (what: string) => page.getByRole("button", { name: what, exact: true });
  const toToday = show("Today");
  const headingOf = (days: number) =>
    page.getByRole("link", { name: new RegExp(`^${dayTitle(days)} `) });
  const finger = await fingerOn(page);
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };

  await measure("goes from the month to three days", {
    prepare: async () => {
      await show("Month").tap();
      await expect(page.getByRole("button", { name: "The month after" })).toBeVisible();
    },
    act: () => show("Week").tap(),
    arrived: () => expect(page.getByRole("button", { name: "The days after" })).toBeVisible(),
  });
  await measure("turns the three days with a swipe", {
    prepare: async () => {
      if (await toToday.isVisible()) await toToday.click();
      await expect(headingOf(0)).toBeInViewport();
    },
    act: async () => {
      await finger.down(width - 60, height / 2);
      await finger.flickTo(width / 3, height / 2);
      await finger.up();
    },
    arrived: () => expect(headingOf(3)).toBeInViewport(),
  });
  await measure("moves the three days by one with a slow swipe", {
    prepare: async () => {
      await page.getByRole("button", { name: "The days after" }).tap();
      await toToday.click();
      await expect(headingOf(-1)).toBeInViewport();
    },
    act: async () => {
      await finger.down(width - 60, height / 2);
      await finger.slideTo(width * 0.55, height / 2);
      await finger.up();
    },
    arrived: () => expect(headingOf(2)).toBeInViewport(),
  });
});

test("opens a day from the month, and turns it", async ({ page, measure }) => {
  const [today, tomorrow] = [dayTitle(0), dayTitle(1)];
  const isOnMonth = () => titleOf(page, today).isHidden();
  const open = () => page.getByRole("link", { name: new RegExp(`^${today} `) }).tap();

  await measure("opens a day from the month", {
    responseBudget: { phone: 260 },
    prepare: async () => {
      if (!(await isOnMonth())) await page.goBack();
      await expect(titleOf(page, today)).toBeHidden();
      await expect(titleOf(page, monthName(0))).toBeVisible();
    },
    act: open,
    arrived: () => expect(titleOf(page, today)).toBeVisible(),
  });
  await measure("goes back to the month from a day", {
    prepare: async () => {
      if (await isOnMonth()) await open();
      await expect(titleOf(page, today)).toBeVisible();
    },
    act: () => wayBackFrom(page, today, monthName(0)).tap(),
    arrived: async () => {
      await expect(titleOf(page, today)).toBeHidden();
      await expect(titleOf(page, monthName(0))).toBeVisible();
    },
  });
  if (await isOnMonth()) await open();
  await measure("turns the day", {
    prepare: async () => {
      if (await titleOf(page, tomorrow).isVisible()) await turn(page, "before");
      await expect(titleOf(page, today)).toBeVisible();
    },
    act: () => turn(page, "after"),
    arrived: () => expect(titleOf(page, tomorrow)).toBeVisible(),
  });
});

test("holds something over a day's hours", async ({ page, measure }) => {
  await page.getByRole("link", { name: new RegExp(`^${dayTitle(2)} `) }).tap();
  await expect(titleOf(page, dayTitle(2))).toBeVisible();
  const finger = await fingerOn(page);
  const sofa = page.getByRole("link", { name: /^Sofa delivery/ });
  const moved = page.getByRole("link", { name: /^Sofa delivery, 12:30/ });

  await measure("moves something over the hours of the day", {
    hold: calendarHoldTakes,
    prepare: async () => {
      if (await moved.isVisible()) await page.keyboard.press("Control+z");
      await expect(page.getByRole("link", { name: /^Sofa delivery, 15:30/ })).toBeVisible();
      await sofa.scrollIntoViewIfNeeded();
    },
    act: async () => {
      const { x, y } = (await sofa.boundingBox()) ?? { x: 0, y: 0 };
      await finger.down(x + 40, y + 12);
      await page.waitForTimeout(400);
      await finger.slideTo(x + 40, y - 120);
      await finger.up();
    },
    arrived: () => expect(moved).toBeVisible(),
  });
});

async function turn(page: Page, way: "before" | "after") {
  await page.getByRole("button", { name: `The day ${way}` }).tap();
}

function monthName(away: number): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + away, 1).toLocaleString("en-GB", {
    month: "long",
  });
}

function dayTitle(away: number): string {
  const day = new Date();
  day.setDate(day.getDate() + away);
  return `${day.toLocaleString("en-GB", { weekday: "long" })} ${day.getDate()}`;
}
