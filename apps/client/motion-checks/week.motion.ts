import { expect, type Page } from "@playwright/test";
import { calendarHoldTakes, holdTakes } from "../src/frame/finger";
import {
  addMadeUpPages,
  fingerOn,
  hasColumns,
  middleOf,
  type Point,
  pageOf,
  rowOf,
  titleOf,
} from "../web-checks/app";
import { dayFromNow, weekFromNow } from "../web-checks/days";
import { signIn } from "../web-checks/sign-in";
import { headingOf, hourTall, openCalendar, pointAt } from "../web-checks/week";
import { test } from "./measure";

const timeToTakeHold = 700;

const today = dayFromNow(0);
const [nextWeek] = weekFromNow(1);

test.beforeEach(async ({ page }) => {
  test.skip(!hasColumns(page), "Only a wide screen has the week");
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
});

test("turns the week, and shows the month in its place", async ({ page, measure }) => {
  const showWeek = page.getByRole("button", { name: "Week", exact: true });
  const showMonth = page.getByRole("button", { name: "Month", exact: true });
  const thisWeek = rowOf(page, today.long);
  await openCalendar(page);
  const finger = await fingerOn(page);

  await measure("turns the week with a swipe", {
    prepare: async () => {
      const toToday = pageOf(page, "Calendar").getByRole("button", { name: "Today", exact: true });
      if (await toToday.isVisible()) await toToday.tap();
      await expect(thisWeek).toBeInViewport();
    },
    act: async () => {
      await finger.down(900, 600);
      await finger.slideTo(500, 600);
      await finger.up();
    },
    arrived: () => expect(rowOf(page, nextWeek?.long ?? "")).toBeInViewport(),
  });
  await measure("goes from the week to the month", {
    prepare: async () => {
      await showWeek.tap();
      await expect(page.getByRole("button", { name: "The week after" })).toBeVisible();
    },
    act: () => showMonth.tap(),
    arrived: () => expect(page.getByRole("button", { name: "The month after" })).toBeVisible(),
  });
});

test("opens a day beside the week", async ({ page, measure }) => {
  await openCalendar(page);
  const day = titleOf(page, today.title);
  const close = page.getByRole("button", { name: `Close ${today.title}` });
  const heading = await headingOf(page, today);

  await measure("opens a day beside the week", {
    prepare: async () => {
      if (await day.isVisible()) await close.tap();
      await expect(day).toBeHidden();
    },
    act: () => page.touchscreen.tap(heading.x, heading.y),
    arrived: () => expect(day).toBeVisible(),
  });
  await measure("closes a day beside the week", {
    prepare: async () => {
      if (await day.isHidden()) {
        const { x, y } = await headingOf(page, today);
        await page.touchscreen.tap(x, y);
      }
      await expect(day).toBeVisible();
    },
    act: () => close.tap(),
    arrived: () => expect(day).toBeHidden(),
  });
});

test("holds something over the week and Today's hours", async ({ page, measure }) => {
  const hours = pageOf(page, "Today, hour by hour");
  const plumber = hours.getByRole("link", { name: "Pay the plumber" });
  const carry = await carrierOf(page);

  await measure("gives a task its time on Today", {
    hold: holdTakes,
    prepare: async () => {
      if (await plumber.isVisible()) await page.keyboard.press("Control+z");
      await expect(plumber).toHaveCount(0);
    },
    act: async () => {
      const row = await middleOf(rowOf(page, "Pay the plumber"));
      await carry(row, await pointAt(page, today, 13.1));
    },
    arrived: () => expect(plumber).toBeVisible(),
  });

  await openCalendar(page);
  const boiler = page.getByRole("link", { name: /^Boiler service/ });
  const atNoon = page.getByRole("link", { name: /^Boiler service, 12:00/ });
  await measure("moves something over the week", {
    hold: calendarHoldTakes,
    prepare: async () => {
      if (await atNoon.isVisible()) await page.keyboard.press("Control+z");
      await expect(boiler).toHaveAccessibleName(/10:00/);
    },
    act: async () => {
      const block = await middleOf(boiler);
      await carry(block, { ...block, y: block.y + 2 * hourTall });
    },
    arrived: () => expect(boiler).toHaveAccessibleName(/12:00/),
  });
});

async function carrierOf(page: Page) {
  const finger = await fingerOn(page);
  return async (from: Point, to: Point) => {
    await finger.down(from.x, from.y);
    await page.waitForTimeout(timeToTakeHold);
    await finger.slideTo(to.x, to.y);
    await finger.up();
  };
}
