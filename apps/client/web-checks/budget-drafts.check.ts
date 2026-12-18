import { addMonths } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { addToBudget } from "./budget";
import { openToday } from "./calendar-pages";
import { captureButton, captureSheet } from "./capture";
import { onPhone, openCard } from "./moving";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  bundleBuildTimeout,
  clickWords,
  closeItem,
  itemLayer,
  listLines,
  todayInBrowser,
} from "./tasks";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 120_000);
  await signIn(page);
  await upToDate(page);
});

function budgetMenu(page: Page) {
  return page.getByRole("button", {
    name: "The Budget space: its colour, drafts and earlier plans",
    exact: true,
  });
}

function draftBar(page: Page, name: string) {
  return page.getByRole("region", { name: `Draft: ${name}`, exact: true });
}

function line(page: Page, kindName: string, words: string) {
  return page
    .getByRole("list", { name: kindName, exact: true })
    .getByRole("listitem")
    .filter({ has: page.getByRole("textbox") })
    .filter({ hasText: words });
}

async function openItem(page: Page, kindName: string, title: string) {
  await clickWords(line(page, kindName, title));
  await page.getByRole("button", { name: `Open ${title}`, exact: true }).click();
  const layer = itemLayer(page, title);
  await expect(layer).toBeVisible();
  return layer;
}

test("tries changes in a draft, leaving the plan as it is until the draft is made the plan, which can be put back", async ({
  page,
}, testInfo) => {
  await addToBudget(page, [
    { kind: BudgetKind.INCOME, title: "Pay", cents: 400_800n },
    { kind: BudgetKind.EXPENSE, heading: "Home" },
    { kind: BudgetKind.EXPENSE, title: "Phone", cents: 8_500n },
    { kind: BudgetKind.EXPENSE, title: "Rent", cents: 210_000n },
    { kind: BudgetKind.SUBSCRIPTION, title: "Streaming", cents: 1_500n },
    { kind: BudgetKind.SUBSCRIPTION, title: "Music", cents: 1_200n },
  ]);
  await openCard(page, "Budget");
  await expect(page.getByText("$2,185 a month · 99%", { exact: true })).toBeVisible();

  await budgetMenu(page).click();
  await page.getByRole("menuitem", { name: "+ Try changes, a new draft, named" }).click();
  await page.getByRole("textbox", { name: "The new draft's name", exact: true }).fill("Cheaper");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  const bar = draftBar(page, "Cheaper");
  await expect(bar).toContainText("0 changes");
  const makeIt = bar.getByRole("button", { name: "Make this the plan", exact: true });
  await expect(makeIt).toBeDisabled();

  const phone = await openItem(page, "Expenses", "Phone");
  await phone.getByRole("button", { name: "Amount: $85", exact: true }).click();
  const amount = phone.getByRole("textbox", { name: "Amount", exact: true });
  await amount.fill("40");
  await amount.press("Enter");
  await expect(phone.getByLabel("Amount: $40, $85 in the plan", { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "budget-draft-item");
  await closeItem(page, "Phone");

  await line(page, "Subscriptions", "Streaming").hover();
  await page.getByRole("button", { name: "Move Streaming, or open its menu", exact: true }).click();
  await page
    .getByRole("menu", { name: "This line" })
    .getByRole("menuitem", { name: "Delete" })
    .click();
  await expect.poll(() => listLines(page, "Subscriptions")).toEqual(["Streaming", "Music"]);
  await expect(bar).toContainText("2 changes");
  await expect(bar).toContainText("$2,212 → $2,152 going out a month");
  await saved(page);
  const breakdown = page.getByRole("group", { name: "The monthly breakdown", exact: true });
  await breakdown.getByRole("button", { name: /^Open Subscriptions, / }).click();
  const brokenDown = page.getByRole("list", { name: "Subscriptions, broken down", exact: true });
  if (!onPhone(page)) await expect(brokenDown).toContainText("Streaming");
  await saveScreenshot(page, testInfo, "budget-draft");
  if (!onPhone(page)) {
    await breakdown
      .getByRole("button", { name: "Back to all the money going out", exact: true })
      .click();
    await breakdown.getByRole("button", { name: /^Open Expenses, / }).click();
    const homesItems = breakdown.getByRole("list", { name: "Home's items", exact: true });
    await expect(
      homesItems.getByLabel("Phone, $40 a month, $85 in the plan", { exact: true }),
    ).toBeVisible();
    await expect(homesItems.getByRole("listitem")).toHaveText([
      /^Phone\$85 \$40$/,
      /^Rent\$2,100$/,
    ]);
  }

  await page.reload();
  await upToDate(page);
  await expect(draftBar(page, "Cheaper")).toBeHidden();
  await expect(page.getByText("$2,185 a month · 99%", { exact: true })).toBeVisible();
  await budgetMenu(page).click();
  const cheaper = page.getByRole("menuitem", {
    name: /^Cheaper, by .* · 2 changes · \$2,152 out$/,
  });
  await expect(cheaper).toBeVisible();
  await saveScreenshot(page, testInfo, "budget-drafts-menu");
  await cheaper.click();
  await expect(page.getByText("$2,185 $2,140 a month · 99%", { exact: true })).toBeVisible();

  await makeIt.click();
  const asking = page.getByRole("dialog", { name: "Change 2 items in the plan?" });
  await asking.getByRole("button", { name: "Make it the plan", exact: true }).click();
  await expect(bar).toBeHidden();
  await expect(page.getByText("$2,140 a month · 99%", { exact: true })).toBeVisible();
  await expect.poll(() => listLines(page, "Subscriptions")).toEqual(["Music"]);

  await saved(page);
  await budgetMenu(page).click();
  await page
    .getByRole("group", { name: "Earlier plans", exact: true })
    .getByRole("menuitem", { name: /^Before “Cheaper”, / })
    .click();
  const before = draftBar(page, "Before “Cheaper”");
  await expect(before).toContainText("2 changes");
  await expect.poll(() => listLines(page, "Subscriptions")).toEqual(["Streaming", "Music"]);
  await saveScreenshot(page, testInfo, "budget-earlier-plan");
});

function draftMenu(page: Page) {
  return page.getByRole("button", {
    name: "This draft: rename it, go back to the plan, open another draft or throw it away",
    exact: true,
  });
}

async function startDraft(page: Page, name: string) {
  await budgetMenu(page).click();
  await page.getByRole("menuitem", { name: "+ Try changes, a new draft, named" }).click();
  await page.getByRole("textbox", { name: "The new draft's name", exact: true }).fill(name);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(draftBar(page, name)).toBeVisible();
}

test("shows a kind a draft takes to nothing as what the draft takes out, no longer going out", async ({
  page,
}, testInfo) => {
  await addToBudget(page, [
    { kind: BudgetKind.INCOME, title: "Pay", cents: 280_000n },
    { kind: BudgetKind.EXPENSE, title: "Rent", cents: 210_000n },
    { kind: BudgetKind.DEBT, title: "Car loan", cents: 38_000n },
    { kind: BudgetKind.BUDGET, title: "Groceries", cents: 65_000n },
  ]);
  await openCard(page, "Budget");
  const breakdown = page.getByRole("group", { name: "The monthly breakdown", exact: true });
  const overIncome = breakdown.getByLabel(/more goes out than comes in$/);
  await expect(overIncome).toHaveCount(1);

  await startDraft(page, "No car");
  await line(page, "Debt", "Car loan").hover();
  await page.getByRole("button", { name: "Move Car loan, or open its menu", exact: true }).click();
  await page
    .getByRole("menu", { name: "This line" })
    .getByRole("menuitem", { name: "Delete" })
    .click();
  await expect(draftBar(page, "No car")).toContainText("1 change");
  await saved(page);

  await expect(overIncome).toHaveCount(0);
  if (onPhone(page)) {
    await expect(
      breakdown.getByLabel("Debt, $0 a month, 0%, $380 in the plan", { exact: true }),
    ).toBeVisible();
  } else {
    const month = breakdown.getByRole("list", { name: "The month, broken down" });
    await expect(month.getByRole("listitem")).toHaveText([
      /^Expenses\$2,10076%$/,
      /^Debt\$380 \$00%$/,
      /^Subscriptions\$00%$/,
      /^Budgets\$65024%$/,
    ]);
  }
  await breakdown.scrollIntoViewIfNeeded();
  await saveScreenshot(page, testInfo, "budget-draft-kind-to-nothing");
});

test("keeps in an item a draft takes out, renames the draft, switches drafts, goes back to the plan and throws a draft away", {
  tag: oneViewport,
}, async ({ page }) => {
  await addToBudget(page, [
    { kind: BudgetKind.EXPENSE, title: "Rent", cents: 210_000n },
    { kind: BudgetKind.SUBSCRIPTION, title: "Streaming", cents: 1_500n },
  ]);
  await openCard(page, "Budget");
  await startDraft(page, "Cheaper");

  await line(page, "Subscriptions", "Streaming").hover();
  await page.getByRole("button", { name: "Move Streaming, or open its menu", exact: true }).click();
  await page
    .getByRole("menu", { name: "This line" })
    .getByRole("menuitem", { name: "Delete" })
    .click();
  await expect(draftBar(page, "Cheaper")).toContainText("1 change");
  const streaming = await openItem(page, "Subscriptions", "Streaming");
  await expect(streaming.getByText("“Cheaper” takes it out of the plan.")).toBeVisible();
  await streaming.getByRole("button", { name: "Keep it", exact: true }).click();
  await expect(streaming.getByText("Changes here go to the draft “Cheaper”.")).toBeVisible();
  await closeItem(page, "Streaming");
  await expect(draftBar(page, "Cheaper")).toContainText("0 changes");

  await draftMenu(page).click();
  await page.getByRole("menuitem", { name: "Rename", exact: true }).click();
  await page.getByRole("textbox", { name: "New name for Cheaper", exact: true }).fill("Leaner");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(draftBar(page, "Leaner")).toBeVisible();

  await startDraft(page, "Bigger");
  await draftMenu(page).click();
  await page
    .getByRole("group", { name: "Other drafts", exact: true })
    .getByRole("menuitem", { name: /^Leaner, / })
    .click();
  await expect(draftBar(page, "Leaner")).toBeVisible();
  await budgetMenu(page).click();
  await expect(page.getByRole("menuitem", { name: /^Leaner, .*, open$/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /^Bigger, .* out$/ })).toBeVisible();
  await budgetMenu(page).click();

  await draftMenu(page).click();
  await page.getByRole("menuitem", { name: /^Back to the plan, / }).click();
  await expect(draftBar(page, "Leaner")).toBeHidden();
  await budgetMenu(page).click();
  await page.getByRole("menuitem", { name: /^Leaner, / }).click();

  await draftMenu(page).click();
  await page.getByRole("menuitem", { name: "Throw away", exact: true }).click();
  const asking = page.getByRole("dialog", { name: "Throw away “Leaner”?" });
  await asking.getByRole("button", { name: "Throw it away", exact: true }).click();
  await expect(draftBar(page, "Leaner")).toBeHidden();
  await saved(page);
  await page.reload();
  await upToDate(page);
  await budgetMenu(page).click();
  await expect(page.getByRole("menuitem", { name: /^Bigger, / })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /^Leaner, / })).toHaveCount(0);
});

test("says when a draft's change was dropped because its item was deleted from the plan", {
  tag: oneViewport,
}, async ({ page }) => {
  await addToBudget(page, [
    { kind: BudgetKind.EXPENSE, title: "Phone", cents: 8_500n },
    { kind: BudgetKind.EXPENSE, title: "Rent", cents: 210_000n },
  ]);
  await openCard(page, "Budget");
  await startDraft(page, "Cheaper");
  const phone = await openItem(page, "Expenses", "Phone");
  await phone.getByRole("button", { name: "Amount: $85", exact: true }).click();
  const amount = phone.getByRole("textbox", { name: "Amount", exact: true });
  await amount.fill("40");
  await amount.press("Enter");
  await closeItem(page, "Phone");
  await draftMenu(page).click();
  await page.getByRole("menuitem", { name: /^Back to the plan, / }).click();

  await line(page, "Expenses", "Phone").hover();
  await page.getByRole("button", { name: "Move Phone, or open its menu", exact: true }).click();
  await page
    .getByRole("menu", { name: "This line" })
    .getByRole("menuitem", { name: "Delete" })
    .click();
  await page
    .getByRole("dialog", { name: "Delete “Phone”?" })
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await budgetMenu(page).click();
  await page.getByRole("menuitem", { name: /^Cheaper, / }).click();

  const bar = draftBar(page, "Cheaper");
  await expect(bar).toContainText("0 changes");
  await expect(bar).toContainText("1 change dropped: its item was deleted from the plan");
  await expect(bar.getByRole("button", { name: "Make this the plan" })).toBeDisabled();
});

test("captures into the draft open in the Budget space, which Undo takes back and making the draft the plan adds", async ({
  page,
}, testInfo) => {
  await addToBudget(page, [{ kind: BudgetKind.EXPENSE, title: "Rent", cents: 210_000n }]);
  await openCard(page, "Budget");
  await startDraft(page, "Moving");
  const bar = draftBar(page, "Moving");

  await captureButton(page, false).click();
  const sheet = captureSheet(page);
  const name = sheet.getByRole("textbox", { name: "Name" });
  const said = sheet.getByRole("status").first();
  await expect(name).toBeFocused();
  await name.fill("Internet");
  await name.press("Enter");
  await page.keyboard.type("45");
  await page.keyboard.press("Enter");
  await expect(said).toHaveText("“Internet” is in Expenses in “Moving”");
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Rent", "Internet"]);
  await expect(bar).toContainText("1 change");
  await sheet.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Rent"]);
  await expect(bar).toContainText("0 changes");

  await name.fill("Water");
  await name.press("Enter");
  await page.keyboard.type("30");
  await sheet.getByRole("button", { name: "Details", exact: true }).click();
  await sheet.getByRole("textbox", { name: "Details" }).fill("Paid with the rent");
  await sheet.getByRole("button", { name: "Add", exact: true }).click();
  await expect(said).toHaveText("“Water” is in Expenses in “Moving”");
  await saveScreenshot(page, testInfo, "budget-draft-capture");
  await name.press("Escape");
  await expect(sheet).toBeHidden();
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Rent", "Water"]);
  await expect(bar).toContainText("1 change");
  await saved(page);
  await saveScreenshot(page, testInfo, "budget-draft-captured");

  await draftMenu(page).click();
  await page.getByRole("menuitem", { name: /^Back to the plan, / }).click();
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Rent"]);
  await budgetMenu(page).click();
  await page.getByRole("menuitem", { name: /^Moving, / }).click();
  await bar.getByRole("button", { name: "Make this the plan", exact: true }).click();
  const asking = page.getByRole("dialog", { name: "Change 1 item in the plan?" });
  await asking.getByRole("button", { name: "Make it the plan", exact: true }).click();
  await expect(bar).toBeHidden();
  await expect.poll(() => listLines(page, "Expenses")).toEqual(["Rent", "Water"]);
  const water = await openItem(page, "Expenses", "Water");
  await expect(water.getByText("Paid with the rent")).toBeVisible();
});

async function changeAmount(item: Locator, from: string, to: string) {
  await item.getByRole("button", { name: `Amount: ${from}`, exact: true }).click();
  const amount = item.getByRole("textbox", { name: "Amount", exact: true });
  await amount.fill(to);
  await amount.press("Enter");
}

test("deletes only the statement a draft sets, keeping the draft's other changes and the plan's statements", {
  tag: oneViewport,
}, async ({ page }) => {
  const lastMonth = addMonths(await todayInBrowser(page), -1);
  await addToBudget(page, [
    {
      kind: BudgetKind.DEBT,
      title: "Card",
      cents: 25_000n,
      statement: { on: lastMonth, balance: 900_000n, rate: 1990 },
    },
  ]);
  await openCard(page, "Budget");
  await startDraft(page, "Cheaper");
  const card = await openItem(page, "Debt", "Card");
  const statement = card.getByRole("group", { name: "From a statement", exact: true });
  await card.getByRole("button", { name: "Set from a statement", exact: true }).click();
  await expect(statement.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
  await expect(statement.getByRole("button", { name: "Delete last statement" })).toHaveCount(0);
  await statement.getByRole("textbox", { name: "Balance", exact: true }).fill("8,400");
  await statement.getByRole("button", { name: "Set it", exact: true }).click();
  await changeAmount(card, "$250", "300");
  await expect(
    card.getByLabel(/^Balance: \$8,400 on .+, \$9,000 on .+ in the plan$/),
  ).toBeVisible();

  await card.getByRole("button", { name: "Set from a statement", exact: true }).click();
  await statement.getByRole("button", { name: "Delete last statement", exact: true }).click();
  const asking = page.getByRole("dialog", { name: /^Delete the statement of \$8,400 on / });
  await expect(asking).toContainText("It comes out of “Cheaper”. The balance then comes from");
  await asking.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(card.getByLabel(/^Balance: \$9,000 on \w+, \w+ \d+$/)).toBeVisible();
  await expect(card.getByLabel("Amount: $300, $250 in the plan", { exact: true })).toBeVisible();
  await saved(page);

  await page.reload();
  await upToDate(page);
  await closeItem(page, "Card");
  await budgetMenu(page).click();
  await page.getByRole("menuitem", { name: /^Cheaper, by / }).click();
  await expect(draftBar(page, "Cheaper")).toBeVisible();
  const again = await openItem(page, "Debt", "Card");
  await expect(again.getByLabel(/^Balance: \$9,000 on \w+, \w+ \d+$/)).toBeVisible();
  await expect(again.getByLabel("Amount: $300, $250 in the plan", { exact: true })).toBeVisible();
  await again.getByRole("button", { name: "Set from a statement", exact: true }).click();
  await expect(statement.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
  await expect(statement.getByRole("button", { name: "Delete last statement" })).toHaveCount(0);
});

test("opens a bill from Today as its item's document, which shows and changes the plan while a draft is open in the Budget", async ({
  page,
}, testInfo) => {
  const today = await todayInBrowser(page);
  await addToBudget(page, [
    { kind: BudgetKind.EXPENSE, title: "Rent", cents: 210_000n, date: today, paidByHand: true },
  ]);
  await openCard(page, "Budget");
  await startDraft(page, "Cheaper");
  const drafted = await openItem(page, "Expenses", "Rent");
  await changeAmount(drafted, "$2,100", "2,000");
  await expect(
    drafted.getByLabel("Amount: $2,000, $2,100 in the plan", { exact: true }),
  ).toBeVisible();
  await closeItem(page, "Rent");
  await saved(page);

  await openToday(page);
  const tasks = page.getByRole("list", { name: "Tasks for today", exact: true });
  await tasks.getByRole("button", { name: /^Rent, \$2,100/ }).click();
  const rent = itemLayer(page, "Rent");
  await expect(rent.getByLabel("Amount: $2,100", { exact: true })).toBeVisible();
  await expect(rent.getByLabel("Paid: By hand", { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "budget-bill-from-today");

  await changeAmount(rent, "$2,100", "2,200");
  await expect(rent.getByLabel("Amount: $2,200", { exact: true })).toBeVisible();
  await closeItem(page, "Rent");
  await expect(tasks.getByRole("button", { name: /^Rent, \$2,200/ })).toBeVisible();
  await saved(page);

  await openCard(page, "Budget");
  await expect(draftBar(page, "Cheaper")).toBeVisible();
  const again = await openItem(page, "Expenses", "Rent");
  await expect(
    again.getByLabel("Amount: $2,000, $2,200 in the plan", { exact: true }),
  ).toBeVisible();
});
