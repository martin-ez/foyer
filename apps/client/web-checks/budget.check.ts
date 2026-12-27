import { expect, type Page, test } from "@playwright/test";
import { sizes, spacing } from "../src/design/tokens";
import {
  brokenWords,
  bundleBuildTimeout,
  fingerOn,
  goTo,
  hasColumns,
  middleOf,
  openApp,
  type PageConnection,
  pageOf,
  reopenWithTextOf,
  rowOf,
  stopTyping,
  tapIn,
  titleOf,
  untilNothingMoves,
  wordsPast,
} from "./app";
import { oneViewport, onlyPhone } from "./browser";
import { holdingFingerOn, type Place } from "./fingers";
import { saveScreenshot } from "./screenshot";
import { housemate, signIn } from "./sign-in";

const housing = ["Housing", "Rent", "Electric company", "Water"];

let connection: PageConnection;

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  connection = await openApp(page);
  await goTo(page, "Budget");
});

test("a held line of the Budget goes into the kind it's dropped in, and Ctrl Z brings it back", async ({
  page,
}, testInfo) => {
  const add = page.getByRole("button", { name: "Add something" });
  await expect(add).toBeVisible();
  await drag(page, "Phone", "Marta’s salary", async () => {
    await expect(add).toBeHidden();
    await saveScreenshot(page, testInfo, "budget-held");
  });
  await expect.poll(() => inOrder(page, "Expenses", "Phone")).toEqual(["Phone", "Expenses"]);
  await expect(page.getByText("“Phone” is in Income")).toBeAttached();
  await expect(page.getByRole("status")).toBeEmpty();
  await page.keyboard.press("Control+z");
  await expect.poll(() => inOrder(page, "Expenses", "Phone")).toEqual(["Expenses", "Phone"]);
});

test("a held heading of the Budget takes its lines along, and reads as moved in a draft", async ({
  page,
}, testInfo) => {
  await draftsButton(page).click();
  await page.getByRole("button", { name: "Try some changes" }).click();
  await untilNothingMoves(page);
  await drag(page, "Housing", "Marta’s salary");
  await expect.poll(() => inOrder(page, "Expenses", ...housing)).toEqual([...housing, "Expenses"]);
  await expect(page.getByText("Moved from Expenses")).toHaveCount(3);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "budget-moved");
});

test("a draft offers to take back only the statement it sets for a Debt", async ({
  page,
}, testInfo) => {
  await draftsButton(page).click();
  await page.getByRole("button", { name: "Try some changes" }).click();
  await untilNothingMoves(page);
  await rowNamed(page, "Credit card").click();
  const sentence = page.getByText(/from the statement of/);
  const takeBack = page.getByRole("button", { name: /^Take back the statement of/ });
  const openOwed = async () => {
    await sentence.getByRole("button").first().click();
    await expect(page.getByRole("tab", { name: /^Still owed/ })).toBeVisible();
    await untilNothingMoves(page);
  };
  await openOwed();
  await expect(takeBack).toBeHidden();
  await saveScreenshot(page, testInfo, "budget-plans-statement");
  for (const key of ["3", "5", "0", "0", "Enter"]) await page.keyboard.press(key);
  await expect(sentence).toContainText("$3,500");
  await openOwed();
  await expect(takeBack).toBeVisible();
  await saveScreenshot(page, testInfo, "budget-drafts-statement");
  await takeBack.click();
  await expect(sentence).toContainText("$4,120");
});

test("a draft that's kept says in the list who made it and how much it changes", {
  tag: oneViewport,
}, async ({ page }) => {
  await tryAnotherAmount(page);
  const card = page.getByRole("region", { name: "New draft" });
  await expect(card).toContainText("Draft by you · 1 change");

  await card.getByRole("button", { name: "Back to the plan" }).click();
  await draftsButton(page).click();
  const kept = page.getByRole("button", { name: "New draft By you · 1 change", exact: true });
  await expect(kept).toBeVisible();
});

test("opening the drafts takes away the message that would lie over them", async ({
  page,
}, testInfo) => {
  await tryAnotherAmount(page);
  await page.getByRole("button", { name: "Make this the plan" }).click();
  await expect(page.getByRole("status")).toContainText("“New draft” is the plan now");
  await draftsButton(page).click();
  await expect(page.getByRole("button", { name: /^Before “New draft”/ })).toBeVisible();
  await expect(page.getByRole("status")).toBeEmpty({ timeout: 2000 });
  await saveScreenshot(page, testInfo, "budget-drafts-after-message");
});

test("a draft's name pasted over two lines goes on one, and Enter keeps it", {
  tag: oneViewport,
}, async ({ page }) => {
  await draftsButton(page).click();
  await page.getByRole("button", { name: "Try some changes" }).click();
  const name = page.getByRole("textbox", { name: "The draft’s name" });
  await name.fill("If Marta\nworks less");
  await name.press("Enter");
  await expect(name).not.toBeFocused();
  await expect(name).toHaveValue("If Marta works less");
  await expect(page.getByRole("region", { name: "If Marta works less" })).toBeVisible();
});

test(
  "in the largest text, sums and a draft's name fit on a phone, and the list of drafts scrolls when it doesn't",
  {
    tag: onlyPhone,
  },
  async ({ page }, testInfo) => {
    await reopenWithTextOf(page, 32, "Budget");
    const sum = page.getByText("$6,550 a month", { exact: true });
    await sum.scrollIntoViewIfNeeded();
    expect(await wordsPast(sum)).toBe(0);

    await tryAnotherAmount(page);
    const name = page.getByRole("textbox", { name: "The draft’s name" });
    const card = page.getByRole("region", { name: "New draft" });
    await name.fill("Rindfleischetikettierungsüberwachungsgesetz");
    await expect(card.getByText(/^Rindfleisch.*…$/)).toHaveCount(0);
    await name.press("Enter");
    await expect(page.getByText(/^Rindfleisch.*…$/)).toBeVisible();
    await expect(name).toHaveValue("Rindfleischetikettierungsüberwachungsgesetz");
    await saveScreenshot(page, testInfo, "budget-largest-text-long-draft");
    await name.fill("If Marta works less");
    await name.press("Enter");
    await expect(name).not.toBeFocused();
    await expect(name).toHaveValue("If Marta works less");
    expect(await wordsPast(name)).toBe(0);
    await saveScreenshot(page, testInfo, "budget-largest-text-draft");

    await page.getByRole("button", { name: "Back to the plan" }).click();
    const message = page.getByRole("status").filter({ hasText: "is kept in Drafts" });
    await expect(message).toBeVisible();
    expect(await brokenWords(message)).toEqual([]);
    await draftsButton(page).click();
    await untilNothingMoves(page);
    const kept = page.getByRole("button", { name: "If Marta works less By you · 1 change" });
    await expect(kept).toBeInViewport({ ratio: 1 });
    const another = page.getByRole("button", { name: "Try some changes" });
    await expect(another).toBeInViewport({ ratio: 1 });
    await saveScreenshot(page, testInfo, "budget-largest-text-drafts");

    const { width = 0 } = page.viewportSize() ?? {};
    await page.setViewportSize({ width, height: 260 });
    await expect(another).not.toBeInViewport({ ratio: 1 });
    const { x, y } = await middleOf(kept);
    const finger = await fingerOn(page);
    await finger.down(x, y);
    await finger.slideTo(x, y - 150);
    await finger.up();
    await expect(another).toBeInViewport({ ratio: 1 });
  },
);

test(
  "in the largest text on a phone, titles and names break only between words, and the bar says all of a title",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await reopenWithTextOf(page, 32, "Budget");
    await rowOf(page, "Water").scrollIntoViewIfNeeded();
    const toTop = page.getByRole("button", { name: "Budget, to the top" });
    await expect(toTop).toBeVisible();
    expect(await wordsPast(toTop.getByText("Budget"))).toBe(0);
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "budget-largest-text-bar");

    await goInto(page, "Expenses");
    expect(await brokenWords(titleOf(page, "Expenses"))).toEqual([]);
    const names = page.getByRole("heading", { level: 3 });
    await expect(names.first()).toBeVisible();
    for (const name of await names.all()) expect(await brokenWords(name)).toEqual([]);
    await saveScreenshot(page, testInfo, "expenses-largest-text");
  },
);

test(
  "in the largest text on a phone, how often a bill comes is changed from fields that are all within the screen",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await reopenWithTextOf(page, 32, "Budget");
    await rowOf(page, "Rent").click();
    await expect(titleOf(page, "Rent")).toBeVisible();
    await untilNothingMoves(page);
    await tapIn(page, "Rent");
    await page.getByRole("button", { name: /^How often: / }).click();
    const panel = page.getByRole("dialog", { name: "How often" });
    await untilNothingMoves(page);
    for (const name of [/^Repeats: /, /^Next due: /, /^Paid: /]) {
      await expect(panel.getByRole("tab", { name })).toBeInViewport({ ratio: 1 });
    }
    await panel.getByRole("tab", { name: /^Next due: / }).click();
    await expect(panel.getByRole("button", { name: "Today" })).toBeInViewport({ ratio: 1 });
    await panel.getByRole("tab", { name: "Paid: By hand" }).click();
    await panel.getByRole("radio", { name: /^Automatic/ }).click();
    await expect(panel.getByRole("tab", { name: "Paid: Automatic" })).toBeVisible();
    await saveScreenshot(page, testInfo, "how-often-largest-text");
  },
);

test(
  "in the largest text on a phone, each kind a bill can be is whole on its button",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await reopenWithTextOf(page, 32, "Budget");
    await rowOf(page, "Rent").click();
    await expect(titleOf(page, "Rent")).toBeVisible();
    await untilNothingMoves(page);
    await tapIn(page, "Rent");
    await page.getByRole("button", { name: /^Kind: / }).click();
    const kinds = page.getByRole("dialog", { name: "Kind" }).getByRole("radio");
    await expect(kinds).toHaveCount(5);
    await untilNothingMoves(page);
    for (const kind of await kinds.all()) expect(await wordsPast(kind)).toBe(0);
    await saveScreenshot(page, testInfo, "kinds-largest-text");
  },
);

test("chosen lines of the Budget go to the kind picked for them", async ({ page }) => {
  const finger = await holdingFingerOn(page);
  await finger.hold(await placeOf(page, "Salary"), "Salary");
  await finger.lift();
  await page.getByRole("button", { name: "Move to" }).click();
  const kinds = page.getByRole("group", { name: "Move to a kind" });
  await expect(kinds.getByRole("button")).toHaveText([
    ...["Income", "Expenses", "Debt", "Subscriptions", "Budgets"],
  ]);
  await kinds.getByRole("button", { name: "Expenses" }).click();
  const order = ["Expenses", "Phone", "Salary", "Housing"];
  await expect.poll(() => inOrder(page, ...order)).toEqual(order);
});

test("a line given another kind says so only where it leaves the page", async ({ page }) => {
  const says = page.getByRole("status");
  const giveKind = async (kind: string) => {
    await page
      .getByRole("button", { name: /^Amount of Phone/ })
      .last()
      .click();
    await page.getByRole("button", { name: /^Kind: / }).click();
    await page.getByRole("radio", { name: kind }).click();
  };
  await giveKind("Income");
  await expect.poll(() => inOrder(page, "Expenses", "Phone")).toEqual(["Phone", "Expenses"]);
  await expect(says).toBeEmpty();
  if (hasColumns(page)) await stopTyping(page);

  await goInto(page, "Income");
  await giveKind("Expenses");
  await expect(says).toContainText("“Phone” is in Expenses");
  await says.getByRole("button", { name: "Undo" }).click();
  await expect(rowOf(page, "Phone")).toBeVisible();
});

test("a tap on a heading's name puts the caret where it lands", async ({ page }, testInfo) => {
  await goInto(page, "Expenses");
  const heading = pageOf(page, "Expenses").getByRole("textbox", { name: "Heading" }).first();
  await expect(heading).toHaveValue("Housing");
  const box = await heading.boundingBox();
  await page.touchscreen.tap((box?.x ?? 0) + 4, (box?.y ?? 0) + (box?.height ?? 0) / 2);
  await expect(heading).toBeFocused();
  await page.keyboard.type("Our ");
  await expect(heading).toHaveValue("Our Housing");
  await saveScreenshot(page, testInfo, "budget-heading-typed");
});

test("a tap on a heading's sum opens it", async ({ page }) => {
  await goInto(page, "Expenses");
  await page.getByRole("link", { name: /^Open Housing/ }).tap();
  await expect(titleOf(page, "Housing")).toBeVisible();
});

test("a tap on a heading's bar opens it", async ({ page }) => {
  await goInto(page, "Expenses");
  await tapOnBarOf(page, "Housing");
  await expect(titleOf(page, "Housing")).toBeVisible();
});

test("offline, a tap on a heading's name says why it can't change, and one on its bar opens it", async ({
  page,
}) => {
  await goInto(page, "Expenses");
  await connection.goOffline();
  await expect(pageOf(page, "Expenses").getByRole("textbox", { name: "Heading" })).toHaveCount(0);
  await tapOnNameOf(page, "Housing");
  await expect(page.getByRole("status")).toContainText("The Budget can change once you’re back");
  await expect(titleOf(page, "Housing")).toBeHidden();

  await tapOnBarOf(page, "Housing");
  await expect(titleOf(page, "Housing")).toBeVisible();
});

test("while someone else writes in a heading, a tap on its name says so, and one on its bar opens it", async ({
  page,
  browser,
}, testInfo) => {
  const context = await browser.newContext(testInfo.project.use);
  const other = await context.newPage();
  await signIn(other, housemate);
  await expect(titleOf(other, "Today")).toBeVisible();
  await goTo(other, "Budget");
  await goInto(page, "Expenses");
  await goInto(other, "Expenses");
  await tapOnNameOf(other, "Housing");
  await other.keyboard.type("Our ");
  await expect(
    pageOf(page, "Expenses").getByRole("img", { name: "housemate is writing here" }),
  ).toBeVisible();
  await tapOnNameOf(page, "Housing");
  await expect(page.getByRole("status")).toContainText("housemate is writing here");
  await expect(titleOf(page, "Our Housing")).toBeHidden();

  await tapOnBarOf(page, "Housing");
  await expect(titleOf(page, "Our Housing")).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "budget-heading-opened-while-written");
  await context.close();
});

test("an amount being typed is taken back by Undo, and its keys start over", async ({ page }) => {
  await page.getByRole("button", { name: /^Amount of Phone/ }).click();
  const panel = page.getByRole("dialog", { name: "Amount" });
  const amount = page.getByRole("toolbar", { name: "Tools" }).getByRole("button", {
    name: /^Amount: /,
  });
  const before = (await amount.getAttribute("aria-label")) ?? "";
  await panel.getByRole("button", { name: "7", exact: true }).click();
  await expect(amount).toHaveAccessibleName("Amount: $7");
  await page.getByRole("button", { name: "Undo the last thing" }).click();
  await expect(amount).toHaveAccessibleName(before);

  await panel.getByRole("button", { name: "8", exact: true }).click();
  await expect(amount).toHaveAccessibleName("Amount: $8");
});

test("a photo dropped on the Budget goes nowhere, and doesn't open", async ({ page }) => {
  const isStopped = await rowNamed(page, "Phone").evaluate((row) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([], "photo.jpg", { type: "image/jpeg" }));
    const { x, y } = row.getBoundingClientRect();
    const at = { dataTransfer, clientX: x + 20, clientY: y + 20, bubbles: true, cancelable: true };
    row.dispatchEvent(new DragEvent("dragover", at));
    return !row.dispatchEvent(new DragEvent("drop", at));
  });
  expect(isStopped).toBe(true);
  await expect(page.getByRole("textbox", { name: "Caption" })).toHaveCount(0);
  await expect(page.getByRole("status")).toBeEmpty();
});

function draftsButton(page: Page) {
  return page.getByRole("button", { name: "Drafts and earlier plans" }).last();
}

async function tryAnotherAmount(page: Page) {
  await draftsButton(page).click();
  await page.getByRole("button", { name: "Try some changes" }).click();
  await untilNothingMoves(page);
  await page.getByRole("button", { name: /^Amount of Phone/ }).click();
  await expect(page.getByRole("dialog", { name: "Amount" })).toBeVisible();
  for (const key of ["6", "0", "Enter"]) await page.keyboard.press(key);
}

async function goInto(page: Page, kind: string) {
  await page.getByRole("link", { name: new RegExp(`^Open ${kind},`) }).tap();
  await expect(titleOf(page, kind)).toBeVisible();
  await untilNothingMoves(page);
}

async function tapOnNameOf(page: Page, heading: string) {
  const { x, y, height } = await boxOfHeading(page, heading);
  await page.touchscreen.tap(x + 4, y + height / 2);
}

async function tapOnBarOf(page: Page, heading: string) {
  const { x, y, height } = await boxOfHeading(page, heading);
  await page.touchscreen.tap(x + 20, y + height + spacing.close + sizes.shareBar / 2);
}

async function boxOfHeading(page: Page, name: string) {
  const heading = pageOf(page, "Expenses").getByRole("heading", { level: 3, name });
  const box = await heading.boundingBox();
  if (!box) throw new Error(`“${name}” isn't on the page.`);
  return box;
}

async function drag(page: Page, name: string, under: string, whileHeld = async () => {}) {
  const finger = await holdingFingerOn(page);
  await rowNamed(page, name).evaluate((row) => row.scrollIntoView({ block: "center" }));
  const [from, to] = [await placeOf(page, name), await placeOf(page, under)];
  await finger.hold(from, name);
  await finger.drag({ x: from.x, y: to.y + 20 }, 320);
  await whileHeld();
  await finger.lift();
}

async function inOrder(page: Page, ...names: string[]): Promise<string[]> {
  const rows = names.map(async (name) => ({ name, ...(await placeOf(page, name)) }));
  return (await Promise.all(rows)).sort((one, other) => one.y - other.y).map(({ name }) => name);
}

async function placeOf(page: Page, name: string): Promise<Place> {
  const box = await rowNamed(page, name).boundingBox();
  if (!box) throw new Error(`“${name}” isn't on the page.`);
  return { x: box.x + 40, y: box.y + box.height / 2 };
}

function rowNamed(page: Page, name: string) {
  const item = page.getByRole("link", { name, exact: true });
  return item.or(page.getByRole("heading", { name })).first();
}
