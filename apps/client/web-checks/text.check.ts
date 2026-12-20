import { randomUUID } from "node:crypto";
import { a4Portrait } from "@foyer/shared";
import {
  expect,
  type Locator,
  type Page,
  type TestInfo,
  test,
  type WebSocketRoute,
} from "@playwright/test";
import { holdToLift, notebookPrint } from "../src/design/tokens";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { fingerOn, middleOf, onPhone } from "./moving";
import {
  chooseGuides,
  expectOnFreshPage,
  freshPage,
  newNote,
  notePage,
  openNotebookOf,
  tapThePaper,
} from "./notes";
import { saveScreenshot } from "./screenshot";
import { housemate, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  createSpace,
  drag,
  itemLayer,
  lyingStill,
  openApp,
  openFromList,
  openSpaceOfItsOwn,
  sameMemberOnAnotherDevice,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

async function openFreshNotePage(page: Page, shared = false) {
  await openApp(page);
  const space = `${shared ? "Shared" : "Space"} ${randomUUID().slice(0, 8)}`;
  await createSpace(page, space, shared ? "shared" : "personal");
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  return { space, sheet: freshPage(page) };
}

async function openNotebookAsHousemate(page: Page, testInfo: TestInfo, space: string) {
  const other = await page.context().browser()?.newContext(testInfo.project.use);
  if (!other) throw new Error("No other context");
  const theirs = await other.newPage();
  await signIn(theirs, housemate);
  await upToDate(theirs);
  await openNotebookOf(theirs, space);
  return { other, theirs };
}

function textGroupNamed(page: Page, text: string | RegExp): Locator {
  return page.getByRole("button", { name: text, exact: typeof text === "string" });
}

function caretOf(field: Locator) {
  return field.evaluate((node) => (node as HTMLTextAreaElement).selectionStart);
}

async function finishWithEscape(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await saved(page);
}

test("types headings, lists, bold and italic on a note's page, and the household sees it", async ({
  page,
}, testInfo) => {
  const { space, sheet } = await openFreshNotePage(page, true);
  await tapThePaper(page, sheet, { x: 0.15, y: 0.2 });

  await page.keyboard.type("# Saturday");
  await expect(page.getByRole("textbox", { name: "Heading 1" })).toHaveValue("Saturday");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Get **oat** milk, *not* dairy 🧺");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- Bread");
  await expect(page.getByRole("textbox", { name: "Bulleted item" })).toHaveValue("Bread");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Sourdough");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Bulleted item" })).toHaveCount(3);
  await page.keyboard.press("Enter");
  await page.keyboard.type("1. Call the plumber");
  await expect(page.getByRole("textbox", { name: "Numbered item" })).toHaveValue(
    "Call the plumber",
  );
  await saveScreenshot(page, testInfo, "text-editing");
  await finishWithEscape(page);

  const written = "Saturday\nGet oat milk, not dairy 🧺\n• Bread\n• Sourdough\n1. Call the plumber";
  await expect(textGroupNamed(page, written)).toBeVisible();
  await saveScreenshot(page, testInfo, "text-on-note-page");
  const { other, theirs } = await openNotebookAsHousemate(page, testInfo, space);
  await expectOnAnotherDevice(textGroupNamed(theirs, written)).toBeVisible();
  await saveScreenshot(theirs, testInfo, "text-on-another-device");
  await other.close();
});

test("keeps the line someone else is writing in as theirs, and shows who it is", async ({
  page,
}, testInfo) => {
  const { space, sheet } = await openFreshNotePage(page, true);
  await tapThePaper(page, sheet, { x: 0.15, y: 0.2 });
  await page.keyboard.type("Shopping");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Bread");
  await finishWithEscape(page);
  await page.reload();
  await upToDate(page);
  await openNotebookOf(page, space);
  const { other, theirs } = await openNotebookAsHousemate(page, testInfo, space);
  await expectOnAnotherDevice(textGroupNamed(theirs, "Shopping\nBread")).toBeVisible();

  await textGroupNamed(page, "Shopping\nBread").click();
  const writing = theirs.getByLabel(/ is writing here$/);
  await expectOnAnotherDevice(writing).toBeVisible();
  await saveScreenshot(theirs, testInfo, "text-someone-writing");
  await textGroupNamed(theirs, "Shopping\nBread").click();
  const lines = theirs.getByRole("textbox", { name: "Text" });
  await expect(lines.last()).not.toBeEditable();
  await expect(lines.first()).toBeEditable();
  await saveScreenshot(theirs, testInfo, "text-editing-beside-someone-writing");

  await page.getByRole("textbox", { name: "Text" }).first().click();
  await expectOnAnotherDevice(lines.first()).not.toBeEditable();
  await expect(lines.last()).toBeEditable();
  await lines.last().click();
  await theirs.keyboard.press("End");
  await theirs.keyboard.type(" and milk");
  const mine = page.getByRole("textbox", { name: "Text" });
  await expectOnAnotherDevice(page.getByLabel(/ is writing here$/)).toBeVisible();
  await expect(mine.last()).not.toBeEditable();
  await expectOnAnotherDevice(mine.last()).toHaveValue("Bread and milk");
  await saveScreenshot(page, testInfo, "text-writing-beside-someone");

  await finishWithEscape(page);
  await expectOnAnotherDevice(writing).toHaveCount(0);
  await expect(lines.first()).toBeEditable();
  await finishWithEscape(theirs);
  await expect(textGroupNamed(page, "Shopping\nBread and milk")).toBeVisible();
  await other.close();
});

test("shows another device's change to the line the caret is in, once what was typed there is saved, the caret beside the same words", {
  tag: oneViewport,
}, async ({ page }) => {
  const { space, sheet } = await openFreshNotePage(page);
  await tapThePaper(page, sheet, { x: 0.15, y: 0.2 });
  await page.keyboard.type("Shopping");
  await finishWithEscape(page);
  const other = await page.context().newPage();
  await openApp(other);
  await openNotebookOf(other, space);

  await textGroupNamed(page, "Shopping").click();
  const mine = page.getByRole("textbox", { name: "Text" });
  await page.keyboard.press("End");
  await page.keyboard.type(" list");
  await saved(page);
  await expectOnAnotherDevice(textGroupNamed(other, "Shopping list")).toBeVisible();
  await textGroupNamed(other, "Shopping list").click();
  await other.keyboard.press("End");
  for (const _ of " list") await other.keyboard.press("Backspace");
  await finishWithEscape(other);

  await expectOnAnotherDevice(mine).toHaveValue("Shopping");
  await expect(mine).toBeFocused();
  expect(await caretOf(mine)).toBe("Shopping".length);
  await page.keyboard.type(" and market");
  await finishWithEscape(page);
  await expectOnAnotherDevice(textGroupNamed(other, "Shopping and market")).toBeVisible();

  await textGroupNamed(page, "Shopping and market").click();
  await page.keyboard.press("End");
  for (const _ of "market") await page.keyboard.press("ArrowLeft");
  await expect.poll(() => caretOf(mine)).toBe("Shopping and ".length);
  await textGroupNamed(other, "Shopping and market").click();
  await other.keyboard.press("Home");
  await other.keyboard.type("Weekly ");
  await finishWithEscape(other);

  await expectOnAnotherDevice(mine).toHaveValue("Weekly Shopping and market");
  await expect(mine).toBeFocused();
  expect(await caretOf(mine)).toBe("Weekly Shopping and ".length);
  await page.keyboard.type("the ");
  await finishWithEscape(page);
  await expectOnAnotherDevice(
    textGroupNamed(other, "Weekly Shopping and the market"),
  ).toBeVisible();
});

test("nests, moves, picks and undoes lines with the keys, and stops at Escape", async ({
  page,
}, testInfo) => {
  const { sheet } = await openFreshNotePage(page);
  await tapThePaper(page, sheet, { x: 0.15, y: 0.2 });
  await page.keyboard.type("- Bread");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Milk");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Eggs");
  const items = page.getByRole("textbox", { name: "Bulleted item" });
  await expect(items).toHaveCount(3);
  const leftOf = async (index: number) => (await boxOf(items.nth(index))).x;
  const outer = await leftOf(0);

  await page.keyboard.press("Tab");
  await expect.poll(() => leftOf(2)).toBeGreaterThan(outer + 1);
  await page.keyboard.press("Shift+Tab");
  await expect.poll(() => leftOf(2)).toBeCloseTo(outer, 0);

  await page.keyboard.press("Alt+ArrowUp");
  await expect(items.nth(1)).toHaveValue("Eggs");
  await expect(items.nth(1)).toBeFocused();

  await items.nth(2).click();
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Tab");
  await expect.poll(() => leftOf(1)).toBeGreaterThan(outer + 1);
  await expect.poll(() => leftOf(2)).toBeCloseTo(await leftOf(1), 0);
  await saveScreenshot(page, testInfo, "text-lines-picked");

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => leftOf(1)).toBeCloseTo(outer, 0);
  await expect.poll(() => leftOf(2)).toBeCloseTo(outer, 0);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(textGroupNamed(page, "• Bread\n• Eggs\n• Milk")).toBeVisible();
  await saved(page);
});

test("steps a list item in and out with a finger swiped along it", async ({ page }, testInfo) => {
  const { sheet } = await openFreshNotePage(page);
  await tapThePaper(page, sheet, { x: 0.15, y: 0.2 });
  await page.keyboard.type("- Bread");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Sourdough");
  const items = page.getByRole("textbox", { name: "Bulleted item" });
  const leftOf = async (index: number) => (await boxOf(items.nth(index))).x;
  const outer = await leftOf(0);
  const swipe = async (by: number) => {
    const box = await boxOf(items.nth(1));
    const from = { x: box.x + box.width / 3, y: box.y + box.height / 2 };
    const finger = await fingerOn(page);
    await finger.down(from);
    for (let step = 1; step <= 12; step++) {
      await finger.move({ x: from.x + (by * step) / 12, y: from.y });
    }
    await finger.up();
  };

  await swipe(80);
  await expect.poll(() => leftOf(1)).toBeGreaterThan(outer + 1);
  await saveScreenshot(page, testInfo, "text-swiped-in");
  await swipe(-80);
  await expect.poll(() => leftOf(1)).toBeCloseTo(outer, 0);
  await finishWithEscape(page);
  await expect(textGroupNamed(page, "• Bread\n• Sourdough")).toBeVisible();
});

test(
  "types headings and numbered lines in a task's document, which the member's other devices show",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwn(page);
    const task = await addTask(page, `Trip ${Date.now()}`);
    await openFromList(page, task);
    await itemLayer(page, task).getByRole("textbox", { name: "Task" }).click();
    await page.keyboard.type("## Pack");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("1. Passports");
    await page.keyboard.press("Escape");
    const heading = (on: Page) => itemLayer(on, task).getByRole("textbox", { name: "Heading 2" });
    const numbered = (on: Page) =>
      itemLayer(on, task).getByRole("textbox", { name: "Numbered item" });
    await expect(heading(page)).toHaveValue("Pack");
    await expect(numbered(page)).toHaveValue("Passports");
    await saved(page);
    await saveScreenshot(page, testInfo, "text-in-task-document");

    const other = await sameMemberOnAnotherDevice(page, space);
    await openFromList(other, task);
    await expectOnAnotherDevice(numbered(other)).toHaveValue("Passports");
    await expect(heading(other)).toHaveValue("Pack");
  },
);

test(
  "can't change text while offline, and can again once back",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    let online = true;
    let connection: WebSocketRoute | undefined;
    await page.routeWebSocket(/\/sync$/, (socket) => {
      if (!online) return socket.close();
      socket.connectToServer();
      connection = socket;
    });
    const { sheet } = await openFreshNotePage(page);
    await tapThePaper(page, sheet, { x: 0.15, y: 0.2 });
    await page.keyboard.type("Written while connected");

    online = false;
    await connection?.close();

    await expect(page.getByRole("textbox", { name: "Text" })).toBeHidden();
    const written = textGroupNamed(page, "Written while connected");
    await expect(written).toBeDisabled();
    await saveScreenshot(page, testInfo, "text-offline");

    online = true;

    await upToDate(page, 40_000);
    await expect(written).toBeEnabled();
  },
);

test("sets text typed on a note's page on its guides: across the page, narrowed by squares and moved onto rows", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  const sheet = freshPage(page);
  const square = notebookPrint.guides.apart;
  const onGuide = (value: number) => Math.abs(value - Math.round(value));

  await tapThePaper(page, sheet, { x: 0.6, y: 0.3 });
  await page.keyboard.type("# Seed swap");
  await page.keyboard.press("Enter");
  await page.keyboard.type("At the church hall, from 10 till 12");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- tomato seeds, the cherry ones");
  await finishWithEscape(page);
  const swap = textGroupNamed(page, /^Seed swap/);
  const typed = await boxOf(swap);
  const scale = typed.height / (4 * square);
  expect(typed.width / scale).toBeCloseTo(a4Portrait.width - 2 * notebookPrint.guides.sides, 0);

  await chooseGuides(page, "Lined");

  const above = await boxOf(swap);
  await page.mouse.click(
    above.x + above.width * 0.2,
    above.y + above.height + 3.5 * square * scale,
  );
  await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
  await page.keyboard.type("Bring envelopes");
  await saveScreenshot(page, testInfo, "text-on-guides-typing");
  await finishWithEscape(page);
  const below = await boxOf(textGroupNamed(page, "Bring envelopes"));
  const first = await boxOf(swap);
  expect(below.x).toBeCloseTo(first.x, 0);
  expect((below.y - first.y) / (square * scale)).toBeCloseTo(7, 1);
  await saveScreenshot(page, testInfo, "text-on-guides");

  await chooseGuides(page, "Grid");
  await swap.click();
  await drag(page, page.getByLabel("Width of the text"), { x: -typed.width / 2, y: 0 });
  await saveScreenshot(page, testInfo, "text-on-guides-narrowed");
  await finishWithEscape(page);
  await expect.poll(async () => (await boxOf(swap)).width).toBeLessThan(typed.width * 0.6);
  const narrowed = await boxOf(swap);
  expect(onGuide(narrowed.width / (square * scale))).toBeLessThan(0.05);

  await drag(page, swap, { x: 1.3 * square * scale, y: 2.4 * square * scale });
  await expect.poll(async () => (await boxOf(swap)).y).toBeGreaterThan(narrowed.y + square * scale);
  const moved = await boxOf(swap);
  expect((moved.x - narrowed.x) / (square * scale)).toBeCloseTo(1, 1);
  expect((moved.y - narrowed.y) / (square * scale)).toBeCloseTo(2, 1);
});

test("turns a note's page under a finger that moves as soon as it touches typed text, and lifts the text once the finger has held it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  const note = `Garden ${Date.now()}`;
  const words = "Seed swap at the church hall";
  await newNote(page, note, words);
  const typed = textGroupNamed(page, words);
  await lyingStill(notePage(page, note, 1));
  const before = await boxOf(typed);
  const finger = await fingerOn(page);

  const from = middleOf(before);
  await finger.down(from);
  for (let step = 1; step <= 12; step++) await finger.move({ x: from.x - step * 20, y: from.y });
  await finger.up(200);
  if (onPhone(page)) {
    await expect(freshPage(page)).toBeVisible();
    const back = middleOf(await boxOf(freshPage(page)));
    await finger.down(back);
    for (let step = 1; step <= 12; step++) await finger.move({ x: back.x + step * 20, y: back.y });
    await finger.up(200);
    await expect(notePage(page, note, 1)).toBeVisible();
  }
  await lyingStill(notePage(page, note, 1));
  const after = await boxOf(typed);
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  await expect(page.getByRole("textbox", { name: "Text" })).toHaveCount(0);

  const held = middleOf(after);
  await finger.down(held);
  await page.waitForTimeout(holdToLift + 200);
  await finger.up();
  await lyingStill(typed);
  expect(await boxOf(typed)).toEqual(after);
  await expect(page.getByRole("textbox", { name: "Text" })).toHaveCount(0);

  await finger.down(held);
  await page.waitForTimeout(holdToLift + 200);
  for (let step = 1; step <= 8; step++) {
    await finger.move({ x: held.x + step * 10, y: held.y + step * 6 });
  }
  await saveScreenshot(page, testInfo, "held-text");
  await finger.up(200);
  await expect.poll(async () => (await boxOf(typed)).y).toBeGreaterThan(after.y + 20);
  await expect(page.getByRole("textbox", { name: "Text" })).toHaveCount(0);
  await saved(page);

  await lyingStill(typed);
  await finger.down(middleOf(await boxOf(typed)));
  await finger.up(60);
  await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
  await finishWithEscape(page);
});
