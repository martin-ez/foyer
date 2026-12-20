import { fromBinary } from "@bufbuild/protobuf";
import { addDays, addMonths } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import {
  type DeviceMessage,
  DeviceMessageSchema,
  type HouseholdMessage,
  HouseholdMessageSchema,
} from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { addBelow, addToBudget, householdMonth } from "./budget";
import { openToday } from "./calendar-pages";
import { onPhone, openCard } from "./moving";
import { saveScreenshot } from "./screenshot";
import { housemate, member, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  bundleBuildTimeout,
  clickWords,
  closeItem,
  documentLine,
  expectHandleWhole,
  itemLayer,
  listLines,
  lyingStill,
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

function breakdown(page: Page) {
  return page.getByRole("group", { name: "The monthly breakdown", exact: true });
}

function backTo(page: Page, name: string) {
  return breakdown(page).getByRole("button", { name: `Back to ${name}`, exact: true });
}

async function breakdownStill(page: Page) {
  const moving = () =>
    breakdown(page).evaluate((shown) =>
      shown.getAnimations({ subtree: true }).some((each) => each.playState === "running"),
    );
  await expect.poll(moving).toBe(false);
}

test("breaks the month down by kind, opens a kind into its parts in the list's order and a heading into its items, and goes back", async ({
  page,
}, testInfo) => {
  await addToBudget(page, householdMonth);
  await openCard(page, "Budget");
  const expenses = breakdown(page).getByRole("button", {
    name: "Open Expenses, $3,325 a month, 58%",
    exact: true,
  });
  await expect(expenses).toBeVisible();
  for (const name of [
    "Open Debt, $630 a month, 11%",
    "Open Subscriptions, $74.96 a month, 1%",
    "Open Budgets, $1,730 a month, 30%",
  ]) {
    await expect(breakdown(page).getByRole("button", { name, exact: true })).toBeVisible();
  }
  if (!onPhone(page)) {
    const month = breakdown(page).getByRole("list", { name: "The month, broken down" });
    await expect(month.getByRole("listitem")).toHaveText([
      /^Expenses\$3,32558%$/,
      /^Debt\$63011%$/,
      /^Subscriptions\$74\.961%$/,
      /^Budgets\$1,73030%$/,
    ]);
  }
  await expect(breakdown(page).getByLabel(/more goes out than comes in$/)).toHaveCount(0);
  await breakdownStill(page);
  await saveScreenshot(page, testInfo, "budget-breakdown");

  await expenses.click();
  await expect(backTo(page, "all the money going out")).toBeVisible();
  const housing = breakdown(page).getByRole("button", {
    name: "Open Housing, 3 items, $2,250 a month, 68%",
    exact: true,
  });
  await expect(housing).toBeVisible();
  if (!onPhone(page)) {
    await expect(breakdown(page).getByText("Expenses · $3,325 · 58%")).toBeVisible();
    const kind = breakdown(page).getByRole("list", { name: "Expenses, broken down" });
    await expect(kind.getByRole("listitem")).toHaveText([
      /^Phone\$853%$/,
      /^Housing\$2,25068%Rent\$2,100Electricity\$120Water\$30$/,
      /^Rent\$2,100$/,
      /^Electricity\$120$/,
      /^Water\$30$/,
      /^Kids\$90027%Childcare\$900$/,
      /^Childcare\$900$/,
      /^Car\$903%Car insurance\$90$/,
      /^Car insurance\$90$/,
    ]);
    const housingsItems = breakdown(page).getByRole("list", { name: "Housing's items" });
    await expect(housingsItems.getByLabel("Rent, $2,100 a month", { exact: true })).toBeVisible();
  }
  await breakdownStill(page);
  await saveScreenshot(page, testInfo, "budget-breakdown-expenses");

  await housing.click();
  await expect(backTo(page, "Expenses")).toBeVisible();
  if (!onPhone(page)) {
    const heading = breakdown(page).getByRole("list", { name: "Housing, broken down" });
    await expect(heading.getByRole("listitem")).toHaveText([
      /^Rent\$2,10093%$/,
      /^Electricity\$1205%$/,
      /^Water\$301%$/,
    ]);
  }
  await backTo(page, "Expenses").click();
  await expect(housing).toBeVisible();
  await backTo(page, "all the money going out").click();
  await expect(expenses).toBeVisible();

  await page.getByRole("heading", { name: "Debt", exact: true }).click();
  await expect(backTo(page, "all the money going out")).toBeInViewport();
  await expect(
    breakdown(page).getByLabel("Car loan, $380 a month, 60%", { exact: true }),
  ).toBeVisible();

  if (!onPhone(page)) {
    const { width } = (await breakdown(page).boundingBox()) ?? { width: 0 };
    const monthsExpensesCut = { x: width * 0.2, y: 20 };
    await breakdown(page).click({ position: monthsExpensesCut });
    await expect(breakdown(page).getByText("Expenses · $3,325 · 58%")).toBeVisible();
    await expect(backTo(page, "all the money going out")).toBeVisible();
  }
});

test("marks where the income ends on the month's strip when more goes out than comes in, and opens a kind tapped past it", async ({
  page,
}, testInfo) => {
  await addToBudget(page, [
    { kind: BudgetKind.INCOME, title: "Pay", cents: 280000n },
    { kind: BudgetKind.EXPENSE, title: "Rent", cents: 210000n },
    { kind: BudgetKind.DEBT, title: "Car loan", cents: 38000n },
    { kind: BudgetKind.BUDGET, title: "Groceries", cents: 65000n },
  ]);
  await openCard(page, "Budget");
  const over = breakdown(page).getByRole("img", {
    name: "$330 a month more goes out than comes in",
    exact: true,
  });
  await expect(over).toBeVisible();
  if (onPhone(page)) {
    await expect(breakdown(page).getByLabel(/^(Open )?Subscriptions, /)).toHaveCount(0);
  } else {
    const month = breakdown(page).getByRole("list", { name: "The month, broken down" });
    await expect(month.getByRole("listitem")).toHaveText([
      /^Expenses\$2,10067%$/,
      /^Debt\$38012%$/,
      /^Subscriptions\$00%$/,
      /^Budgets\$65021%$/,
    ]);
  }
  await breakdownStill(page);
  await saveScreenshot(page, testInfo, "budget-breakdown-over");

  const { width } = (await breakdown(page).boundingBox()) ?? { width: 0 };
  await breakdown(page).click({ position: { x: width - 6, y: 20 } });
  await expect(backTo(page, "all the money going out")).toBeVisible();
  await expect(
    breakdown(page).getByLabel("Groceries, $650 a month, 100%", { exact: true }),
  ).toBeVisible();
  await expect(over).toHaveCount(0);
  await breakdownStill(page);
  await saveScreenshot(page, testInfo, "budget-breakdown-over-opened");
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
  await addBelow(page, "Phone plan", "Heading 2");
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

test("changes the Budget's colour from its menu, which offers drafts beside it", {
  tag: oneViewport,
}, async ({ page }) => {
  await openCard(page, "Budget");
  const menu = page.getByRole("button", {
    name: "The Budget space: its colour, drafts and earlier plans",
    exact: true,
  });
  await menu.click();
  await expect(page.getByRole("menuitem")).toHaveText(["Change colour", /^\+ Try changes/]);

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
  await addBelow(page, "Phone", "Heading 2");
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

type Lane = { sent: DeviceMessage["message"][]; received: HouseholdMessage["message"][] };

function followLane(page: Page): Lane {
  const lane: Lane = { sent: [], received: [] };
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      if (typeof payload !== "string") {
        lane.sent.push(fromBinary(DeviceMessageSchema, payload).message);
      }
    });
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload !== "string") {
        lane.received.push(fromBinary(HouseholdMessageSchema, payload).message);
      }
    });
  });
  return lane;
}

function othersInList({ received }: Lane) {
  const here = received.findLast(
    (message) => message.case === "here" && message.value.listSpaceId !== "",
  );
  return here?.case === "here" ? here.value.members.length : null;
}

function locksSince({ sent }: Lane, from: number) {
  return sent.slice(from).filter(({ case: kind }) => kind === "lock").length;
}

function typedTexts({ received }: Lane) {
  return received.flatMap((message) => (message.case === "typed" ? [message.value.text] : []));
}

function writerOf(page: Page, email: string) {
  return page.getByLabel(`${email.split("@")[0]} is writing here`);
}

async function openItem(page: Page, kindName: string, title: string): Promise<Locator> {
  await clickWords(line(page, kindName, title));
  await page.getByRole("button", { name: `Open ${title}`, exact: true }).click();
  const layer = itemLayer(page, title);
  await expect(layer).toBeVisible();
  return layer;
}

test("shows what someone else types in the Budget's list and an item's document on the plan, and keeps their line theirs, but nothing typed in a draft", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 180_000);
  await addToBudget(page, [
    { kind: BudgetKind.INCOME, title: "Pay", cents: 400800n },
    { kind: BudgetKind.EXPENSE, title: "Phone", cents: 8500n },
  ]);
  await openCard(page, "Budget");
  const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
  const other = await context.newPage();
  const lane = followLane(other);
  await signIn(other, housemate);
  await upToDate(other);
  await openCard(other, "Budget");
  await expectOnAnotherDevice.poll(() => othersInList(lane)).toBe(1);

  const mine = field(page, "Expenses", "Budget item");
  const theirs = field(other, "Expenses", "Budget item");
  await theirs.click();
  await other.keyboard.press("End");
  await other.keyboard.type(" plan", { delay: 60 });
  await expectOnAnotherDevice(mine).toHaveValue("Phone plan");
  await expect(writerOf(page, housemate)).toBeVisible();
  await expect(mine).not.toBeEditable();
  await saveScreenshot(page, testInfo, "budget-typing-live");
  await other.keyboard.press("Escape");
  await saved(other);
  await expectOnAnotherDevice(writerOf(page, housemate)).toHaveCount(0);
  await expect(mine).toBeEditable();

  const myPay = field(page, "Income", "Budget item");
  await theirs.click();
  await expectOnAnotherDevice(mine).not.toBeEditable();
  await field(other, "Income", "Budget item").click();
  await other.keyboard.press("End");
  await other.keyboard.type(" day", { delay: 60 });
  await expectOnAnotherDevice(myPay).toHaveValue("Pay day");
  await expect(myPay).not.toBeEditable();
  await expect(writerOf(page, housemate)).toHaveCount(1);
  await expect(mine).toBeEditable();
  await other.keyboard.press("Escape");
  await saved(other);
  await expectOnAnotherDevice(myPay).toBeEditable();

  await openItem(other, "Income", "Pay day");
  const closing = lane.sent.length;
  await closeItem(other, "Pay day");
  await field(other, "Income", "Budget item").click();
  await expect.poll(() => locksSince(lane, closing)).toBeGreaterThan(0);
  expect(locksSince(lane, closing)).toBe(1);
  await expectOnAnotherDevice(myPay).not.toBeEditable();
  await expect(mine).toBeEditable();
  await other.keyboard.press("Escape");
  await saved(other);

  const myItem = await openItem(page, "Expenses", "Phone plan");
  await myItem.getByRole("textbox").first().click();
  await page.keyboard.type("Ends in");
  await page.keyboard.press("Escape");
  await saved(page);
  const theirItem = await openItem(other, "Expenses", "Phone plan");
  const theirWords = theirItem.getByRole("textbox").first();
  await expectOnAnotherDevice(theirWords).toHaveValue("Ends in");
  await theirWords.click();
  await other.keyboard.press("End");
  await other.keyboard.type(" 4242", { delay: 60 });
  const myWords = myItem.getByRole("textbox").first();
  await expectOnAnotherDevice(myWords).toHaveValue("Ends in 4242");
  await expect(writerOf(page, housemate)).toBeVisible();
  await expect(myWords).not.toBeEditable();
  await other.keyboard.press("Escape");
  await saved(other);
  await expectOnAnotherDevice(myWords).toBeEditable();
  await closeItem(other, "Phone plan");
  await closeItem(page, "Phone plan");

  await other
    .getByRole("button", {
      name: "The Budget space: its colour, drafts and earlier plans",
      exact: true,
    })
    .click();
  await other.getByRole("menuitem", { name: "+ Try changes, a new draft, named" }).click();
  await other.getByRole("textbox", { name: "The new draft's name", exact: true }).fill("Cheaper");
  await other.getByRole("button", { name: "Start", exact: true }).click();
  await expect(other.getByRole("region", { name: "Draft: Cheaper", exact: true })).toBeVisible();
  const inDraft = lane.sent.length;
  await theirs.click();
  await other.keyboard.press("End");
  await other.keyboard.type(" deal", { delay: 60 });
  await other.keyboard.press("Escape");
  await saved(other);
  await expect(theirs).toHaveValue("Phone plan deal");
  await clickWords(line(other, "Expenses", "Phone plan deal"));
  await other.getByRole("button", { name: "Open Phone plan deal", exact: true }).click();
  const draftedItem = other
    .getByRole("dialog")
    .filter({ has: other.getByRole("heading", { name: "Phone plan deal", exact: true }) });
  await draftedItem.getByRole("textbox").first().click();
  await other.keyboard.press("End");
  await other.keyboard.type(", old card", { delay: 60 });
  await other.keyboard.press("Escape");
  await saved(other);
  await draftedItem.getByRole("button", { name: "Close Phone plan deal", exact: true }).click();
  await expect(draftedItem).toBeHidden();
  const lockedOrTyped = lane.sent
    .slice(inDraft)
    .filter(({ case: kind }) => kind === "lock" || kind === "typing");
  expect(lockedOrTyped).toEqual([]);
  await expect(mine).toHaveValue("Phone plan");
  await expect(writerOf(page, housemate)).toHaveCount(0);
  await expect(mine).toBeEditable();

  await mine.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" line", { delay: 60 });
  await expectOnAnotherDevice.poll(() => typedTexts(lane)).toContain("Phone plan line");
  await expect(writerOf(other, member)).toHaveCount(0);
  await expect(theirs).toHaveValue("Phone plan deal");
  await expect(theirs).toBeEditable();
  await saveScreenshot(other, testInfo, "budget-draft-typing-alone");
  await page.keyboard.press("Escape");
  await saved(page);

  await context.close();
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

async function openFromBudget(page: Page, kindName: string, title: string): Promise<Locator> {
  await openCard(page, "Budget");
  await clickWords(line(page, kindName, title));
  await page.getByRole("button", { name: `Open ${title}`, exact: true }).click();
  const layer = itemLayer(page, title);
  await expect(layer).toBeVisible();
  return layer;
}

test("opens a debt from the Budget as its document, sets it from a statement and keeps its description, after a reload", async ({
  page,
}, testInfo) => {
  await addToBudget(page, [{ kind: BudgetKind.DEBT, title: "Card", cents: 25000n }]);
  await openFromBudget(page, "Debt", "Card");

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

  await closeItem(page, "Card");
});

test("shows a line's + and grip whole in the Budget's list and on an item's document to a mouse, with its menu whole on the screen", async ({
  page,
}, testInfo) => {
  await addToBudget(page, [{ kind: BudgetKind.EXPENSE, title: "Phone", cents: 8500n }]);
  await openCard(page, "Budget");
  await expectHandleWhole(page, line(page, "Expenses", "Phone").getByRole("textbox"), "Phone");
  await saveScreenshot(page, testInfo, "budget-list-handle");

  const phone = await openItem(page, "Expenses", "Phone");
  await lyingStill(phone);
  await phone.getByRole("textbox").first().click();
  await page.keyboard.type("Paid on the 3rd");
  await page.keyboard.press("Enter");
  await page.keyboard.type("The bill comes by email");
  await page.keyboard.press("Escape");
  const words = "The bill comes by email";
  await expectHandleWhole(page, await documentLine(page, "Phone", words), words, phone);
  await saveScreenshot(page, testInfo, "budget-item-handle");
});

test("reads a debt paid off before this month as Paid off, counting it in no sum", {
  tag: oneViewport,
}, async ({ page }) => {
  const lastMonth = addMonths(await todayInBrowser(page), -1);
  await addToBudget(page, [
    { kind: BudgetKind.INCOME, title: "Pay", cents: 400800n },
    { kind: BudgetKind.EXPENSE, title: "Rent", cents: 210000n },
    {
      kind: BudgetKind.DEBT,
      title: "Car loan",
      cents: 38000n,
      date: lastMonth,
      statement: { on: lastMonth, balance: 0n, rate: 0 },
    },
    { kind: BudgetKind.DEBT, title: "Card", cents: 12000n },
  ]);

  await openCard(page, "Budget");
  await expect(page.getByText("$120 a month · 5%", { exact: true })).toBeVisible();
  await expect(page.getByText("$2,100 a month · 95%", { exact: true })).toBeVisible();
  await expect(page.getByText("Paid off", { exact: true })).toBeVisible();
  await expect(kind(page, "Debt").getByText("$380", { exact: true })).toBeHidden();
  await expect(kind(page, "Debt").getByText("$120", { exact: true })).toBeVisible();
});

test("changes a debt's balance and rate in place, and leaves them as they were when a statement is cancelled", {
  tag: oneViewport,
}, async ({ page }) => {
  await addToBudget(page, [{ kind: BudgetKind.DEBT, title: "Card", cents: 25000n }]);
  const card = await openFromBudget(page, "Debt", "Card");

  await card.getByRole("button", { name: "Yearly rate: Not set", exact: true }).click();
  const first = card.getByRole("group", { name: "From a statement", exact: true });
  await first.getByRole("textbox", { name: "Balance", exact: true }).fill("8400");
  await first.getByRole("textbox", { name: "Yearly rate", exact: true }).fill("19.9");
  await first.getByRole("button", { name: /^On / }).click();
  await first.getByRole("radio", { name: /^\w+, \w+ 1, \d{4}/ }).click();
  await expect(first.getByRole("button", { name: /^On \w+, \w+ 1$/ })).toBeVisible();
  await first.getByRole("button", { name: "Set it", exact: true }).click();
  await expect(card.getByLabel("Yearly rate: 19.9%", { exact: true })).toBeVisible();
  await expect(card.getByLabel(/^Balance: \$8,400 on \w+, \w+ 1$/)).toBeVisible();

  await card.getByRole("button", { name: /^Balance: \$8,400 on / }).click();
  const balance = card.getByRole("textbox", { name: "Balance", exact: true });
  await balance.fill("8,000");
  await balance.press("Enter");
  await expect(card.getByLabel(/^Balance: \$8,000 on /)).toBeVisible();

  await card.getByRole("button", { name: "Yearly rate: 19.9%", exact: true }).click();
  const typedRate = card.getByRole("textbox", { name: "Yearly rate", exact: true });
  await typedRate.fill("21.9");
  await typedRate.press("Enter");
  await expect(card.getByLabel("Yearly rate: 21.9%", { exact: true })).toBeVisible();

  await card.getByRole("button", { name: "Set from a statement", exact: true }).click();
  const statement = card.getByRole("group", { name: "From a statement", exact: true });
  await statement.getByRole("textbox", { name: "Balance", exact: true }).fill("100");
  await statement.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(statement).toBeHidden();
  await expect(card.getByLabel("Balance today: $8,000", { exact: true })).toBeVisible();
  await expect(card.getByLabel("Yearly rate: 21.9%", { exact: true })).toBeVisible();
});

test("deletes a debt's last statement, asking first, so its balance comes from the one before, after a reload", async ({
  page,
}, testInfo) => {
  const lastMonth = addMonths(await todayInBrowser(page), -1);
  await addToBudget(page, [
    {
      kind: BudgetKind.DEBT,
      title: "Card",
      cents: 25000n,
      statement: { on: lastMonth, balance: 900000n, rate: 1990 },
    },
  ]);
  const card = await openFromBudget(page, "Debt", "Card");
  await card.getByRole("button", { name: "Set from a statement", exact: true }).click();
  const setting = card.getByRole("group", { name: "From a statement", exact: true });
  await setting.getByRole("textbox", { name: "Balance", exact: true }).fill("8,400");
  await setting.getByRole("button", { name: "Set it", exact: true }).click();
  await expect(card.getByLabel(/^Balance: \$8,400 on /)).toBeVisible();

  await card.getByRole("button", { name: "Set from a statement", exact: true }).click();
  const statement = card.getByRole("group", { name: "From a statement", exact: true });
  await saveScreenshot(page, testInfo, "budget-statement-delete");
  await statement.getByRole("button", { name: "Delete last statement", exact: true }).click();
  await expect(statement).toBeHidden();
  const asking = page.getByRole("dialog", { name: /^Delete the statement of \$8,400 on / });
  await asking.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(asking).toBeHidden();
  await expect(card.getByLabel(/^Balance: \$8,400 on /)).toBeVisible();

  await card.getByRole("button", { name: "Set from a statement", exact: true }).click();
  await statement.getByRole("button", { name: "Delete last statement", exact: true }).click();
  await expect(asking).toContainText("The balance then comes from the statement of $9,000 on");
  await saveScreenshot(page, testInfo, "budget-statement-delete-asking");
  await asking.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(asking).toBeHidden();
  await expect(card.getByLabel(/^Balance: \$9,000 on /)).toBeVisible();
  await saved(page);

  await page.reload();
  await upToDate(page);
  await expect(card.getByLabel(/^Balance: \$9,000 on /)).toBeVisible();
  await expect(card.getByLabel("Yearly rate: 19.9%", { exact: true })).toBeVisible();

  await card.getByRole("button", { name: "Set from a statement", exact: true }).click();
  await statement.getByRole("button", { name: "Delete last statement", exact: true }).click();
  const last = page.getByRole("dialog", { name: /^Delete the statement of \$9,000 on / });
  await expect(last).toContainText("The balance and yearly rate then read Not set.");
  await last.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(card.getByLabel("Balance: Not set", { exact: true })).toBeVisible();
  await expect(card.getByLabel("Yearly rate: Not set", { exact: true })).toBeVisible();

  await card.getByRole("button", { name: "Set from a statement", exact: true }).click();
  await expect(statement.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
  await expect(statement.getByRole("button", { name: "Delete last statement" })).toHaveCount(0);
});

test("brings a bill paid automatically since weeks ago onto Today on its next due date once it's paid by hand, not overdue", async ({
  page,
}, testInfo) => {
  const today = await todayInBrowser(page);
  const weekly = { repeat: "FREQ=WEEKLY", date: addDays(today, -28) };
  await addToBudget(page, [{ kind: BudgetKind.EXPENSE, title: "Water", cents: 3000n, ...weekly }]);
  const water = await openFromBudget(page, "Expenses", "Water");
  const due = await water.getByLabel(/^Next due: /).getAttribute("aria-label");

  await water.getByRole("button", { name: "Paid: Automatically", exact: true }).click();
  await page.getByRole("menuitem", { name: "By hand" }).click();
  await expect(water.getByLabel("Paid: By hand", { exact: true })).toBeVisible();
  await expect(water.getByLabel(due ?? "", { exact: true })).toBeVisible();
  await closeItem(page, "Water");

  await openToday(page);
  const tasks = page.getByRole("list", { name: "Tasks for today" });
  const bill = tasks.getByRole("listitem").filter({ hasText: "Water" });
  await expect(bill).toContainText("$30");
  await expect(bill).not.toContainText("since");
  await saveScreenshot(page, testInfo, "budget-paid-by-hand-today");
});

test("changes a budget item's amount, who pays it, when it's next due, how often it comes and its kind from its document, kept after a reload", {
  tag: oneViewport,
}, async ({ page }) => {
  await addToBudget(page, [{ kind: BudgetKind.EXPENSE, title: "Rent", cents: 210000n }]);
  const rent = await openFromBudget(page, "Expenses", "Rent");

  await rent.getByRole("button", { name: "Amount: $2,100", exact: true }).click();
  const amount = rent.getByRole("textbox", { name: "Amount", exact: true });
  await amount.fill("2,150");
  await amount.press("Enter");
  await expect(rent.getByLabel("Amount: $2,150", { exact: true })).toBeVisible();

  await rent.getByRole("button", { name: "Paid: Automatically", exact: true }).click();
  await page.getByRole("menuitem", { name: "By hand" }).click();
  await expect(rent.getByLabel("Paid: By hand", { exact: true })).toBeVisible();

  await rent.getByRole("button", { name: /^Next due: / }).click();
  const due = page.getByRole("dialog", { name: "When “Rent” is next due" });
  await expect(due).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(due).toBeHidden();
  await rent.getByRole("button", { name: /^Next due: / }).click();
  await due.getByRole("radio", { name: /^\w+, \w+ 15, \d{4}/ }).click();
  await expect(due).toBeHidden();
  await expect(rent.getByLabel(/^Next due: \w+, \w+ 15/)).toBeVisible();

  await rent.getByRole("button", { name: /^How often: / }).click();
  await page.getByRole("menuitem", { name: "Every 3 months" }).click();
  await expect(
    rent.getByLabel("How often: Every 3 months, on the 15th", { exact: true }),
  ).toBeVisible();
  await expect(rent.getByLabel(/^In a month: \$716/)).toBeVisible();

  await rent.getByRole("button", { name: "Expense, in Budget", exact: true }).click();
  await page.getByRole("menuitem", { name: "Subscription" }).click();
  await expect(
    rent.getByRole("button", { name: "Subscription, in Budget", exact: true }),
  ).toBeVisible();

  await saved(page);
  await page.reload();
  await upToDate(page);
  await expect(
    rent.getByRole("button", { name: "Subscription, in Budget", exact: true }),
  ).toBeVisible();
  await expect(rent.getByLabel("Amount: $2,150", { exact: true })).toBeVisible();
  await expect(rent.getByLabel("Paid: By hand", { exact: true })).toBeVisible();
  await expect(
    rent.getByLabel("How often: Every 3 months, on the 15th", { exact: true }),
  ).toBeVisible();
});
