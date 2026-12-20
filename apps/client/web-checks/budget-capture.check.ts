import { BudgetKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { addBelow, addToBudget } from "./budget";
import { captureButton, captureSheet } from "./capture";
import { shownOnMonth } from "./month-picker";
import { openCard } from "./moving";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import { bundleBuildTimeout, itemLayer, listLines } from "./tasks";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 90_000);
  await signIn(page);
  await upToDate(page);
});

const nameField = (page: Page) => captureSheet(page).getByRole("textbox", { name: "Name" });
const amountField = (page: Page) => captureSheet(page).getByRole("textbox", { name: "Amount" });
const chip = (page: Page, name: RegExp) => captureSheet(page).getByRole("button", { name });
const said = (page: Page) => captureSheet(page).getByRole("status").first();

async function openBudgetCapture(page: Page, kind = "Expenses") {
  await captureButton(page, false).click();
  await expect(captureSheet(page).getByRole("button", { name: `Kind: ${kind}` })).toBeVisible();
  await expect(nameField(page)).toBeFocused();
}

test("adds an expense with the capture in the Budget space: its name, then its amount, how often it comes and what that comes to in a month", async ({
  page,
}, testInfo) => {
  await addToBudget(page, [{ kind: BudgetKind.EXPENSE, title: "Rent", cents: 210000n }]);
  await openCard(page, "Budget");
  await openBudgetCapture(page);

  await nameField(page).fill("Groceries");
  await nameField(page).press("Enter");
  await expect(amountField(page)).toBeFocused();
  await page.keyboard.type("150");
  await expect(captureSheet(page).getByRole("button", { name: "Add", exact: true })).toBeEnabled();

  await chip(page, /^How often: Monthly$/).click();
  const often = page.getByRole("radiogroup", { name: "How often" });
  await expect(often.getByRole("radio", { name: /^Every month, on the \d+/ })).toBeChecked();
  await saveScreenshot(page, testInfo, "budget-capture-often");
  await often.getByRole("radio", { name: /^Every week, on / }).click();
  await expect(often).toBeHidden();
  await expect(chip(page, /^How often: Every week$/)).toBeVisible();
  await expect(captureSheet(page).getByText("$650 a month", { exact: true })).toBeVisible();
  await expect(chip(page, /^Paid: by hand/)).toBeVisible();
  await saveScreenshot(page, testInfo, "budget-capture");

  await amountField(page).press("Enter");
  await expect(said(page)).toHaveText("“Groceries” is in Expenses");
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toHaveValue("");
  await expect(chip(page, /^How often: Every week$/)).toBeVisible();
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Rent", "Groceries"]);
  await expect(page.getByRole("list", { name: "Expenses" }).getByText("$650")).toBeVisible();
});

test("adds a debt with its balance and rate, and opens it from the capture with them", {
  tag: oneViewport,
}, async ({ page }) => {
  await openCard(page, "Budget");
  await openBudgetCapture(page);

  await captureSheet(page).getByRole("button", { name: "Kind: Expenses" }).click();
  await captureSheet(page)
    .getByRole("radiogroup", { name: "Kind" })
    .getByRole("radio", { name: "Debt", exact: true })
    .click();
  await nameField(page).fill("Car loan");
  await amountField(page).fill("380");
  await chip(page, /^Paid: by hand/).click();
  await expect(chip(page, /^Paid: automatically/)).toBeVisible();
  await chip(page, /^Balance: not set$/).click();
  const balance = captureSheet(page).getByRole("group", { name: "Balance" });
  await balance.getByRole("textbox", { name: "Balance", exact: true }).fill("12,000");
  await balance.getByRole("textbox", { name: "Yearly rate", exact: true }).fill("6.9");
  await expect(chip(page, /^Balance: \$12,000 · 6\.9%$/)).toBeVisible();

  await captureSheet(page).getByRole("button", { name: "Add", exact: true }).click();
  await expect(said(page)).toHaveText("“Car loan” is in Debt");
  await captureSheet(page).getByRole("button", { name: "Open", exact: true }).click();
  const loan = itemLayer(page, "Car loan");
  await expect(loan.getByRole("button", { name: "Debt, in Budget", exact: true })).toBeVisible();
  await expect(loan.getByLabel("Amount: $380", { exact: true })).toBeVisible();
  await expect(loan.getByLabel("Paid: Automatically", { exact: true })).toBeVisible();
  await expect(loan.getByLabel("Yearly rate: 6.9%", { exact: true })).toBeVisible();
  await expect(loan.getByLabel(/^Balance: \$12,000 on /)).toBeVisible();
  await saved(page);
});

test("takes an added item back with Undo, and adds nothing until it has a name and an amount", {
  tag: oneViewport,
}, async ({ page }) => {
  await openCard(page, "Budget");
  await openBudgetCapture(page);
  const add = captureSheet(page).getByRole("button", { name: "Add", exact: true });

  await nameField(page).fill("Internet");
  await expect(add).toBeDisabled();
  await amountField(page).fill("abc");
  await expect(
    captureSheet(page).getByText("An amount is a number, as in 250 or 12.50.", { exact: true }),
  ).toBeVisible();
  await expect(add).toBeDisabled();
  await amountField(page).fill("60");
  await add.click();
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Internet"]);

  await captureSheet(page).getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => listLines(page, "Expenses")).toEqual([]);

  await nameField(page).fill("Water");
  await chip(page, /^How often: /).click();
  await expect(chip(page, /^How often: /)).toBeFocused();
  await expect(page.getByRole("radiogroup", { name: "How often" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("radiogroup", { name: "How often" })).toBeHidden();
  await expect(captureSheet(page)).toBeVisible();
  await nameField(page).press("Escape");
  await expect(captureSheet(page)).toBeHidden();
});

test(
  "adds an item right after the line whose + offered Item here, in that line's kind",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    await addToBudget(page, [
      { kind: BudgetKind.EXPENSE, title: "Rent", cents: 210000n },
      { kind: BudgetKind.EXPENSE, title: "Phone", cents: 8500n },
      { kind: BudgetKind.SUBSCRIPTION, title: "Music", cents: 1100n },
      { kind: BudgetKind.SUBSCRIPTION, title: "News", cents: 900n },
    ]);
    await openCard(page, "Budget");
    const itemHere = async (kindName: string, words: string) => {
      await page
        .getByRole("list", { name: kindName, exact: true })
        .getByRole("listitem")
        .filter({ hasText: words })
        .hover();
      await addBelow(page, words, "Item here");
    };

    await page
      .getByRole("list", { name: "Expenses", exact: true })
      .getByRole("listitem")
      .filter({ hasText: "Rent" })
      .hover();
    await page.getByRole("button", { name: "Add a line below Rent", exact: true }).click();
    const adding = page.getByRole("menu", { name: "Add a line" });
    await expect(adding.getByRole("menuitem")).toHaveText([/Item here/, /Heading 2/, /Heading 3/]);
    await saveScreenshot(page, testInfo, "budget-item-here");
    const plus = page.getByRole("button", { name: "Add a line below Rent", exact: true });
    await expect(plus).toHaveAttribute("aria-expanded", "true");
    await plus.click();
    await expect(adding).toBeHidden();
    await plus.click();
    await adding.getByRole("menuitem", { name: "Item here", exact: true }).click();
    await expect(captureSheet(page).getByRole("button", { name: "Kind: Expenses" })).toBeVisible();
    await expect(nameField(page)).toBeFocused();
    await nameField(page).fill("Internet");
    await nameField(page).press("Enter");
    await page.keyboard.type("60");
    await page.keyboard.press("Enter");
    await expect(said(page)).toHaveText("“Internet” is in Expenses");
    await expect.poll(() => listLines(page, "Expenses")).toEqual(["Rent", "Internet", "Phone"]);
    await nameField(page).fill("Water");
    await amountField(page).fill("40");
    await amountField(page).press("Enter");
    await expect
      .poll(() => listLines(page, "Expenses"))
      .toEqual(["Rent", "Internet", "Water", "Phone"]);
    await page.keyboard.press("Escape");
    await expect(captureSheet(page)).toBeHidden();

    await itemHere("Subscriptions", "Music");
    await expect(
      captureSheet(page).getByRole("button", { name: "Kind: Subscriptions" }),
    ).toBeVisible();
    await expect(nameField(page)).toBeFocused();
    await nameField(page).fill("Video");
    await amountField(page).fill("12");
    await amountField(page).press("Enter");
    await expect.poll(() => listLines(page, "Subscriptions")).toEqual(["Music", "Video", "News"]);
    await saved(page);
  },
);

test("shows the chips each kind has, and adds an item every few weeks, due on a picked day, with its details, opened with ⌘Return", {
  tag: oneViewport,
}, async ({ page }) => {
  await openCard(page, "Budget");
  await openBudgetCapture(page);
  const chooseKind = async (from: string, to: string) => {
    await captureSheet(page)
      .getByRole("button", { name: `Kind: ${from}` })
      .click();
    await captureSheet(page)
      .getByRole("radiogroup", { name: "Kind" })
      .getByRole("radio", { name: to, exact: true })
      .click();
  };
  await nameField(page).fill("Cleaner");

  await chooseKind("Expenses", "Income");
  await expect(chip(page, /^How often: /)).toBeVisible();
  await expect(chip(page, /^Next due: /)).toBeVisible();
  await expect(chip(page, /^Paid: /)).toHaveCount(0);
  await chooseKind("Income", "Budgets");
  await expect(chip(page, /^How often: /)).toHaveCount(0);
  await expect(chip(page, /^Next due: /)).toHaveCount(0);
  await expect(chip(page, /^Paid: /)).toHaveCount(0);
  await chooseKind("Budgets", "Expenses");
  await expect(nameField(page)).toHaveValue("Cleaner");
  await expect(chip(page, /^Paid: by hand/)).toBeVisible();

  await amountField(page).fill("90");
  await chip(page, /^Next due: /).click();
  await (await shownOnMonth(page, captureSheet(page), "2027-01-12")).click();
  await expect(chip(page, /^Next due: Tue, Jan 12/)).toBeVisible();
  await chip(page, /^How often: /).click();
  const often = page.getByRole("radiogroup", { name: "How often" });
  await often.getByRole("radio", { name: "Every 2 weeks, on Tuesdays", exact: true }).click();
  await often.getByRole("button", { name: "More weeks apart", exact: true }).click();
  await expect(
    often.getByRole("radio", { name: "Every 3 weeks, on Tuesdays", exact: true }),
  ).toBeChecked();
  await chip(page, /^How often: /).click();
  await expect(chip(page, /^How often: Every 3 weeks$/)).toBeVisible();
  await expect(captureSheet(page).getByText("$130 a month", { exact: true })).toBeVisible();

  await captureSheet(page).getByRole("button", { name: "Details", exact: true }).click();
  const details = captureSheet(page).getByRole("textbox", { name: "Details" });
  await expect(details).toBeFocused();
  await details.fill("Every other Tuesday");
  await details.press("ControlOrMeta+Enter");

  const cleaner = itemLayer(page, "Cleaner");
  await expect(cleaner.getByLabel("Amount: $90", { exact: true })).toBeVisible();
  await expect(
    cleaner.getByLabel("How often: Every 3 weeks, on Tuesday", { exact: true }),
  ).toBeVisible();
  await expect(cleaner.getByLabel(/^Next due: Tue, Jan 12/)).toBeVisible();
  await expect(cleaner.getByRole("textbox").first()).toHaveValue("Every other Tuesday");
  await saved(page);
});
