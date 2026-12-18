import { BudgetKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { addToBudget } from "./budget";
import { openToday } from "./calendar-pages";
import { openCard } from "./moving";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  bundleBuildTimeout,
  clickWords,
  itemLayer,
  listLines,
  openApp,
  todayInBrowser,
} from "./tasks";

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

function field(page: Page, kindName: string, lineKind: string) {
  return kind(page, kindName).getByRole("textbox", { name: lineKind, exact: true }).first();
}

function caretOf(shown: Locator) {
  return shown.evaluate((node) => (node as HTMLTextAreaElement).selectionStart);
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

test("shows another device's change to the line the caret is in, the caret where it was or at the end", {
  tag: oneViewport,
}, async ({ page }) => {
  await addToBudget(page, [{ kind: BudgetKind.EXPENSE, title: "Phone", cents: 8500n }]);
  await openCard(page, "Budget");
  await line(page, "Expenses", "Phone").hover();
  await page.getByRole("button", { name: "Add a line below Phone", exact: true }).click();
  await page.keyboard.type("Housing costs");
  await page.keyboard.press("Escape");
  await saved(page);
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Phone", "Housing costs"]);
  const other = await page.context().newPage();
  await openApp(other);
  await openCard(other, "Budget");

  const mine = field(page, "Expenses", "Budget item");
  await clickWords(mine);
  await expect.poll(() => caretOf(mine)).toBe(0);
  await field(other, "Expenses", "Budget item").click();
  await other.keyboard.press("End");
  await other.keyboard.type(" plan");
  await other.keyboard.press("Escape");
  await saved(other);

  await expectOnAnotherDevice(mine).toHaveValue("Phone plan");
  await expect(mine).toBeFocused();
  expect(await caretOf(mine)).toBe(0);
  await page.keyboard.type("Cell ");
  await page.keyboard.press("Escape");
  await saved(page);
  await expectOnAnotherDevice(field(other, "Expenses", "Budget item")).toHaveValue(
    "Cell Phone plan",
  );

  const heading = field(page, "Expenses", "Heading 2");
  await heading.click();
  await page.keyboard.press("End");
  await field(other, "Expenses", "Heading 2").click();
  await other.keyboard.press("End");
  for (const _ of " costs") await other.keyboard.press("Backspace");
  await other.keyboard.press("Escape");
  await saved(other);

  await expectOnAnotherDevice(heading).toHaveValue("Housing");
  await expect(heading).toBeFocused();
  expect(await caretOf(heading)).toBe("Housing".length);
  await page.keyboard.type(" and bills");
  await page.keyboard.press("Escape");
  await saved(page);
  await expectOnAnotherDevice(field(other, "Expenses", "Heading 2")).toHaveValue(
    "Housing and bills",
  );
});

test("shows a bill paid by hand on Today on its due date, with its amount in the household's currency", {
  tag: oneViewport,
}, async ({ page }) => {
  const today = await todayInBrowser(page);
  await addToBudget(page, [
    { kind: BudgetKind.EXPENSE, title: "Rent", cents: 210000n, date: today, paidByHand: true },
    { kind: BudgetKind.EXPENSE, title: "Water", cents: 3000n, date: today },
  ]);

  await openToday(page);

  const tasks = page.getByRole("list", { name: "Tasks for today" });
  await expect(tasks.getByRole("listitem").filter({ hasText: "Rent" })).toContainText("$2,100");
  await expect(tasks.getByRole("listitem").filter({ hasText: "Water" })).toHaveCount(0);
});

test("opens a debt from the Budget as its document, sets it from a statement and keeps its description, after a reload", async ({
  page,
}, testInfo) => {
  await addToBudget(page, [{ kind: BudgetKind.DEBT, title: "Card", cents: 25000n }]);
  await openCard(page, "Budget");
  await clickWords(line(page, "Debt", "Card"));
  await page.getByRole("button", { name: "Open Card", exact: true }).click();

  const card = itemLayer(page, "Card");
  await expect(card.getByRole("button", { name: "Debt, in Budget", exact: true })).toBeVisible();
  await expect(card.getByLabel("Amount: $250", { exact: true })).toBeVisible();
  await expect(
    card.getByText("Set a balance and a yearly rate to work these out.", { exact: true }),
  ).toBeVisible();

  await card.getByRole("button", { name: "Set from a statement", exact: true }).click();
  const statement = card.getByRole("group", { name: "From a statement", exact: true });
  await statement.getByRole("textbox", { name: "Balance", exact: true }).fill("8,400");
  await statement.getByRole("textbox", { name: "Yearly rate", exact: true }).fill("19.9");
  await statement.getByRole("button", { name: "Set it", exact: true }).click();
  await expect(statement).toBeHidden();
  await expect(card.getByLabel("Balance today: $8,400", { exact: true })).toBeVisible();
  await expect(card.getByLabel(/^Paid off: /)).toBeVisible();

  await card.getByRole("textbox").first().click();
  await page.keyboard.type("Ends in 4242");
  await page.keyboard.press("Escape");
  await saved(page);
  await saveScreenshot(page, testInfo, "budget-item");

  await page.reload();
  await upToDate(page);
  await expect(card.getByLabel("Balance today: $8,400", { exact: true })).toBeVisible();
  await expect(card.getByRole("textbox").first()).toHaveValue("Ends in 4242");
});
