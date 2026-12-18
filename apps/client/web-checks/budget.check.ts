import { BudgetKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { addToBudget } from "./budget";
import { openCard } from "./moving";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import { bundleBuildTimeout, listLines } from "./tasks";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 90_000);
  await signIn(page);
  await upToDate(page);
});

function kind(page: Page, name: string) {
  return page.getByRole("list", { name, exact: true });
}

function line(page: Page, kindName: string, words: string) {
  return kind(page, kindName)
    .getByRole("listitem")
    .filter({ has: page.getByRole("textbox") })
    .filter({ hasText: words });
}

test("opens the Budget from its card, with each kind's items, what they come to in a month and their share of what goes out", async ({
  page,
}, testInfo) => {
  await addToBudget(page, [
    { kind: BudgetKind.INCOME, title: "Pay", cents: 400800n },
    { kind: BudgetKind.EXPENSE, title: "Phone", cents: 8500n },
    { kind: BudgetKind.EXPENSE, title: "Rent", cents: 210000n },
    { kind: BudgetKind.DEBT, title: "Car loan", cents: 38000n },
  ]);

  await openCard(page, "Budget");

  for (const name of ["Income", "Expenses", "Debt", "Subscriptions", "Budgets"]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await expect(page.getByText("$4,008 a month", { exact: true })).toBeVisible();
  await expect(page.getByText("$2,185 a month · 85%", { exact: true })).toBeVisible();
  await expect(page.getByText("$380 a month · 15%", { exact: true })).toBeVisible();
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Phone", "Rent"]);
  await expect(kind(page, "Expenses").getByText("$2,100", { exact: true })).toBeVisible();
  await expect(page.getByText("Nothing yet", { exact: true })).toHaveCount(2);
  await saveScreenshot(page, testInfo, "budget");
});

test("renames an item, adds a heading with the + beside a line and deletes a line from its menu, kept after a reload", {
  tag: oneViewport,
}, async ({ page }) => {
  await addToBudget(page, [
    { kind: BudgetKind.EXPENSE, title: "Phone", cents: 8500n },
    { kind: BudgetKind.EXPENSE, title: "Rent", cents: 210000n },
  ]);
  await openCard(page, "Budget");
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Phone", "Rent"]);

  await line(page, "Expenses", "Phone").getByRole("textbox").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" plan");
  await line(page, "Expenses", "Phone").hover();
  await page.getByRole("button", { name: "Add a line below Phone plan", exact: true }).click();
  await page.keyboard.type("Housing");
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Phone plan", "Housing", "Rent"]);
  await expect(kind(page, "Expenses").getByRole("textbox", { name: "Heading 2" })).toHaveValue(
    "Housing",
  );

  await line(page, "Expenses", "Rent").hover();
  await page.getByRole("button", { name: "Move Rent, or open its menu", exact: true }).click();
  await page
    .getByRole("menu", { name: "This line" })
    .getByRole("menuitem", { name: "Delete" })
    .click();
  const asking = page.getByRole("dialog", { name: "Delete “Rent”?" });
  await asking.getByRole("button", { name: "Delete", exact: true }).click();
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Phone plan", "Housing"]);
  await expect(page.getByText("$85 a month · 100%", { exact: true })).toBeVisible();

  await saved(page);
  await page.reload();
  await upToDate(page);
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Phone plan", "Housing"]);
});

test("changes the Budget's colour from its menu, which offers nothing else", {
  tag: oneViewport,
}, async ({ page }) => {
  await openCard(page, "Budget");
  const menu = page.getByRole("button", { name: "This space: change its colour", exact: true });
  await menu.click();
  await expect(page.getByRole("menuitem")).toHaveText(["Change colour"]);

  await page.getByRole("menuitem", { name: "Change colour" }).click();
  const colours = page.getByRole("radiogroup", { name: "Budget's colour" });
  await colours.getByRole("radio", { name: "Plum" }).click();
  await expect(colours).toBeHidden();

  await saved(page);
  await page.reload();
  await upToDate(page);
  await menu.click();
  await page.getByRole("menuitem", { name: "Change colour" }).click();
  await expect(colours.getByRole("radio", { name: "Plum" })).toBeChecked();
});
