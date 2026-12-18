import { expect, type Page } from "@playwright/test";
import { addToBudget, householdMonth } from "../web-checks/budget";
import { inView, openHousehold, restingMiddleOf, tap, test } from "./motion";

let filled = false;

test.beforeEach(async ({ page }) => {
  await openHousehold(page);
  if (!filled) {
    await addToBudget(page, householdMonth);
    filled = true;
  }
  await inView(page, "Budget");
});

function breakdown(page: Page) {
  return page.getByRole("group", { name: "The monthly breakdown", exact: true });
}

function expenses(page: Page) {
  return breakdown(page).getByRole("button", {
    name: "Open Expenses, $3,325 a month, 58%",
    exact: true,
  });
}

function backToTheMonth(page: Page) {
  return breakdown(page).getByRole("button", {
    name: "Back to all the money going out",
    exact: true,
  });
}

/** Waits until the breakdown shows the month or Expenses, as it does once the budget is in. */
async function shown(page: Page) {
  await expect(expenses(page).or(backToTheMonth(page))).toBeVisible();
}

test("opens a kind in the Budget's breakdown", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("opens a kind in the Budget's breakdown", {
    prepare: async () => {
      await shown(page);
      if (await backToTheMonth(page).isVisible()) await backToTheMonth(page).click();
      at = await restingMiddleOf(page, expenses(page));
    },
    act: () => tap(page, at),
    arrived: () => expect(backToTheMonth(page)).toBeVisible(),
  });
});

test("goes back to the month in the Budget's breakdown", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("goes back to the month in the Budget's breakdown", {
    prepare: async () => {
      await shown(page);
      if (await expenses(page).isVisible()) await expenses(page).click();
      at = await restingMiddleOf(page, backToTheMonth(page));
    },
    act: () => tap(page, at),
    arrived: () => expect(expenses(page)).toBeVisible(),
  });
});
