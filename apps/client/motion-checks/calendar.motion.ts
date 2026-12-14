import { expect, type Page } from "@playwright/test";
import { backToToday, paperPile, show } from "../web-checks/calendar-pages";
import { fingerOn, onPhone } from "../web-checks/moving";
import { viewTitle } from "../web-checks/tasks";
import {
  inView,
  openHousehold,
  restingMiddleOf,
  sizeOf,
  slide,
  tap,
  test,
  untilStill,
} from "./motion";

test.beforeEach(async ({ page }) => {
  await openHousehold(page);
  await inView(page, "Calendar");
  await backToToday(page);
});

async function showOnly(page: Page, span: "Day" | "Week") {
  const putBack = page.getByRole("button", { name: "Put them back", exact: true });
  if (await putBack.isVisible()) await putBack.click();
  await show(page, span);
  if (!onPhone(page)) await expect(page.getByRole("radio", { name: span })).toBeChecked();
}

test("turns the Calendar's day to the next", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  let before = "";
  await showOnly(page, "Day");
  await measure("turns the Calendar to the next day", {
    prepare: async () => {
      before = (await viewTitle(page).textContent()) ?? "";
      at = await restingMiddleOf(page, page.getByRole("button", { name: "Next day", exact: true }));
    },
    act: () => tap(page, at),
    arrived: () => expect(viewTitle(page)).not.toHaveText(before),
  });
});

test("switches the Calendar from its day to its week, on a wide screen", async ({
  page,
  measure,
}) => {
  test.skip(onPhone(page), "A phone lays the week over the day from its pile.");
  let at = { x: 0, y: 0 };
  await measure("switches the Calendar from day to week", {
    prepare: async () => {
      await showOnly(page, "Day");
      at = await restingMiddleOf(page, page.getByRole("radio", { name: "Week" }));
    },
    act: () => tap(page, at),
    arrived: () => expect(page.getByRole("radio", { name: "Week" })).toBeChecked(),
  });
});

test("switches the Calendar from its week to its month, on a wide screen", async ({
  page,
  measure,
}) => {
  test.skip(onPhone(page), "A phone lays the month over the day from its pile.");
  let at = { x: 0, y: 0 };
  await measure("switches the Calendar from week to month", {
    prepare: async () => {
      await showOnly(page, "Week");
      at = await restingMiddleOf(page, page.getByRole("radio", { name: "Month" }));
    },
    act: () => tap(page, at),
    arrived: () => expect(page.getByRole("radio", { name: "Month" })).toBeChecked(),
  });
});

test("opens the pile of the Calendar's papers on a phone", async ({ page, measure }) => {
  test.skip(!onPhone(page), "Only a phone keeps the week and the month in a pile.");
  let at = { x: 0, y: 0 };
  await measure("opens the pile of the Calendar's papers", {
    prepare: async () => {
      await showOnly(page, "Day");
      at = await restingMiddleOf(page, paperPile(page));
    },
    act: () => tap(page, at),
    arrived: () => expect(page.getByRole("button", { name: /^Week, / })).toBeVisible(),
  });
});

test("lays the Calendar's week over its day on a phone", async ({ page, measure }) => {
  test.skip(!onPhone(page), "Only a phone lays the week over the day.");
  let at = { x: 0, y: 0 };
  await measure("lays the week over the day", {
    budget: { phone: 80 },
    prepare: async () => {
      await showOnly(page, "Day");
      await paperPile(page).click();
      at = await restingMiddleOf(page, page.getByRole("button", { name: /^Week, / }));
    },
    act: () => tap(page, at),
    arrived: () => expect(paperPile(page)).not.toHaveAttribute("aria-label", /week/i),
  });
});

test("pulls the Calendar's week off its day on a phone", async ({ page, measure }) => {
  test.skip(!onPhone(page), "Only a phone lays the week over the day.");
  let from = { x: 0, y: 0 };
  let to = { x: 0, y: 0 };
  await measure("pulls the week off the day", {
    budget: { phone: 60 },
    prepare: async () => {
      await showOnly(page, "Week");
      await untilStill(page);
      const { width, height } = await sizeOf(page);
      from = { x: width * 0.85, y: height * 0.68 };
      to = { x: width * 0.85, y: height * 0.99 };
    },
    act: async () => slide(page, await fingerOn(page), from, to),
    arrived: () =>
      expect(paperPile(page)).toHaveAttribute("aria-label", "Day page, week and month"),
  });
});
