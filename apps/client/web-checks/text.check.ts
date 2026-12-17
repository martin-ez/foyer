import { a4Portrait } from "@foyer/shared";
import {
  expect,
  type Locator,
  type Page,
  type TestInfo,
  test,
  type WebSocketRoute,
} from "@playwright/test";
import { notebookPrint, sizes } from "../src/design/tokens";
import { fittedCamera, openingCamera } from "../src/page/sheet-camera";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { openDayInWeek } from "./calendar-pages";
import { fingerOn, onPhone, openCard } from "./moving";
import { chooseGuides, expectOnFreshPage, freshPage, openNotebookOf } from "./notes";
import { choosePageTool, pageToolsMenu } from "./pages";
import { saveScreenshot } from "./screenshot";
import { housemate, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  drag,
  itemLayer,
  openSpaceOfItsOwn,
  sameMemberOnAnotherDevice,
  taskRow,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

function weeksNoOtherCheckUses(testInfo: TestInfo, which: number): number {
  return 11 + 2 * which + (testInfo.project.name === "ipad" ? 0 : 1);
}

async function openDay(page: Page, weeks: number, email?: string) {
  await signIn(page, email);
  await upToDate(page);
  await openCard(page, "Calendar");
  return openDayInWeek(page, weeks, 3);
}

function openPage(page: Page, name: string | RegExp): Locator {
  return page.getByLabel(name, { exact: typeof name === "string" }).last();
}

async function paperAsItOpens(page: Page, sheet: Locator) {
  const desk = await boxOf(sheet);
  const { width: hours, gap } = sizes.aroundPage.hours;
  const camera = onPhone(page)
    ? openingCamera({ ...desk, aside: sizes.margin.phone + hours + gap }, a4Portrait, "height")
    : fittedCamera(desk, a4Portrait);
  return {
    x: desk.x + camera.x,
    y: desk.y + camera.y,
    width: a4Portrait.width * camera.scale,
    height: a4Portrait.height * camera.scale,
  };
}

async function addTextAt(page: Page, sheet: Locator, across: number, down: number) {
  await choosePageTool(page, "Add text");
  await expect(page.getByText("Tap the page where the text goes.")).toBeVisible();
  const paper = await paperAsItOpens(page, sheet);
  await page.mouse.click(paper.x + paper.width * across, paper.y + paper.height * down);
  await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
}

function textGroupNamed(page: Page, text: string | RegExp): Locator {
  return page.getByRole("button", { name: text, exact: typeof text === "string" });
}

async function done(page: Page) {
  await page.getByRole("button", { name: "Done" }).click();
  await expect(
    pageToolsMenu(page)
      .or(page.getByRole("button", { name: "Add text" }))
      .first(),
  ).toBeVisible();
  await saved(page);
}

test("types headings, lists, bold and italic on a day page, and the household sees it", async ({
  page,
}, testInfo) => {
  const weeks = weeksNoOtherCheckUses(testInfo, 0);
  const day = await openDay(page, weeks);
  await addTextAt(page, openPage(page, day), 0.1, 0.12);

  await page.keyboard.type("# Saturday");
  await expect(page.getByRole("textbox", { name: "Heading 1" })).toHaveValue("Saturday");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Get **oat** milk, *not* dairy 🧺");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- Bread");
  await expect(page.getByRole("textbox", { name: "Bulleted item" })).toHaveValue("Bread");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Sourdough");
  await page.getByRole("button", { name: "Indent" }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Bulleted item" })).toHaveCount(3);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Call the plumber");
  await page.getByRole("radio", { name: "Numbered item" }).click();
  await saveScreenshot(page, testInfo, "text-editing");
  await done(page);

  const written = "Saturday\nGet oat milk, not dairy 🧺\n• Bread\n• Sourdough\n1. Call the plumber";
  await expect(textGroupNamed(page, written)).toBeVisible();
  await saveScreenshot(page, testInfo, "text-on-day-page");
  const other = await page.context().browser()?.newContext(testInfo.project.use);
  if (!other) throw new Error("No other context");
  const theirs = await other.newPage();
  await openDay(theirs, weeks, housemate);
  await expectOnAnotherDevice(textGroupNamed(theirs, written)).toBeVisible();
  await saveScreenshot(theirs, testInfo, "text-on-another-device");
  await other.close();
});

test("keeps the line someone else is writing in as theirs, and shows who it is", async ({
  page,
}, testInfo) => {
  const weeks = weeksNoOtherCheckUses(testInfo, 6);
  const day = await openDay(page, weeks);
  await addTextAt(page, openPage(page, day), 0.1, 0.12);
  await page.keyboard.type("Shopping");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Bread");
  await done(page);
  const other = await page.context().browser()?.newContext(testInfo.project.use);
  if (!other) throw new Error("No other context");
  const theirs = await other.newPage();
  await openDay(theirs, weeks, housemate);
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

  await done(page);
  await expectOnAnotherDevice(writing).toHaveCount(0);
  await expect(lines.first()).toBeEditable();
  await done(theirs);
  await expect(textGroupNamed(page, "Shopping\nBread and milk")).toBeVisible();
  await other.close();
});

test("moves, resizes, splits and joins text", async ({ page }, testInfo) => {
  const day = await openDay(page, weeksNoOtherCheckUses(testInfo, 1));
  const sheet = openPage(page, day);
  await addTextAt(page, sheet, 0.1, 0.1);
  await page.keyboard.type("Groceries");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Chores, a long line that wraps when the text is made narrow enough");
  await done(page);
  const whole = textGroupNamed(page, /^Groceries Chores/);

  const before = await boxOf(whole);
  const paper = await paperAsItOpens(page, sheet);
  await drag(page, whole, { x: paper.width * 0.05, y: paper.height * 0.15 });
  await expect
    .poll(async () => (await boxOf(whole)).y)
    .toBeGreaterThan(before.y + paper.height * 0.1);

  await whole.click();
  const handle = page.getByLabel("Width of the text");
  await drag(page, handle, { x: -before.width / 2, y: 0 });
  await done(page);
  await expect.poll(async () => (await boxOf(whole)).width).toBeLessThan(before.width * 0.75);
  await expect.poll(async () => (await boxOf(whole)).height).toBeGreaterThan(before.height);

  await whole.click();
  await page.getByRole("textbox", { name: "Text" }).last().click();
  await page.getByRole("button", { name: "Split here" }).click();
  await done(page);
  await expect(textGroupNamed(page, "Groceries")).toBeVisible();
  await expect(textGroupNamed(page, /^Chores/)).toBeVisible();
  await saveScreenshot(page, testInfo, "text-split");

  await textGroupNamed(page, "Groceries").click();
  await page.getByRole("button", { name: "Join the text below" }).click();
  await done(page);
  await expect(whole).toBeVisible();
  await expect(textGroupNamed(page, "Groceries")).toBeHidden();
});

test("styles selected words with their strip, nests lines with the bar and the keyboard, and deletes text", async ({
  page,
}, testInfo) => {
  const day = await openDay(page, weeksNoOtherCheckUses(testInfo, 3));
  const sheet = openPage(page, day);
  await page.getByRole("button", { name: "Add text" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Add text" })).toBeVisible();
  await addTextAt(page, sheet, 0.1, 0.1);

  await page.keyboard.type("Call plumber");
  for (let times = 0; times < "plumber".length; times += 1) {
    await page.keyboard.press("Shift+ArrowLeft");
  }
  const words = page.getByRole("toolbar", { name: "Selected words" });
  await words.getByRole("button", { name: "Bold" }).click();
  await expect(page.getByRole("textbox", { name: "Text" })).toHaveValue("Call **plumber**");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- Bread");
  await page.getByRole("button", { name: "Indent" }).click();
  await page.getByRole("button", { name: "Outdent" }).click();
  await page.keyboard.type(" fresh");
  for (let times = 0; times < "fresh".length; times += 1) {
    await page.keyboard.press("Shift+ArrowLeft");
  }
  await words.getByRole("button", { name: "Italic" }).click();
  const bread = page.getByRole("textbox", { name: "Bulleted item" });
  await expect(bread).toHaveValue("Bread *fresh*");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Text" }).last()).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(bread).toBeFocused();
  await expect(page.getByRole("textbox")).toHaveCount(2);
  await done(page);

  const written = textGroupNamed(page, "Call plumber\n• Bread fresh");
  await expect(written).toBeVisible();
  await saveScreenshot(page, testInfo, "text-styled");
  await written.click();
  await page.getByRole("button", { name: "Delete text" }).click();
  await expect(written).toBeHidden();
  await expect(page.getByRole("button", { name: "Add text" })).toBeVisible();
  await saved(page);
});

test("nests, moves, picks and undoes lines with the keys, and stops at Escape", async ({
  page,
}, testInfo) => {
  const day = await openDay(page, weeksNoOtherCheckUses(testInfo, 4));
  await addTextAt(page, openPage(page, day), 0.1, 0.1);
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
  const day = await openDay(page, weeksNoOtherCheckUses(testInfo, 5));
  await addTextAt(page, openPage(page, day), 0.1, 0.1);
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
  await done(page);
  await expect(textGroupNamed(page, "• Bread\n• Sourdough")).toBeVisible();
});

test(
  "types headings and numbered lines in a task's document, which the member's other devices show",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwn(page);
    const task = await addTask(page, `Trip ${Date.now()}`);
    await taskRow(page, task).click();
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
    await taskRow(other, task).click();
    await expectOnAnotherDevice(numbered(other)).toHaveValue("Passports");
    await expect(heading(other)).toHaveValue("Pack");
  },
);

test("can't change text while offline", { tag: oneViewport }, async ({ page }, testInfo) => {
  let online = true;
  let connection: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/sync$/, (socket) => {
    if (!online) return socket.close();
    socket.connectToServer();
    connection = socket;
  });
  const day = await openDay(page, weeksNoOtherCheckUses(testInfo, 2));
  await addTextAt(page, openPage(page, day), 0.1, 0.2);
  await page.keyboard.type("Written while connected");

  online = false;
  await connection?.close();

  await expect(page.getByText("Text can't be changed while offline.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Text" })).toBeHidden();
  const written = textGroupNamed(page, "Written while connected");
  await expect(written).toBeDisabled();
  await expect(page.getByRole("button", { name: "Add text" })).toBeDisabled();
  await saveScreenshot(page, testInfo, "text-offline");

  online = true;

  await upToDate(page, 40_000);
  await expect(written).toBeEnabled();
});

test("says in a phone's page tools menu that text can't be added while offline", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone keeps a page's tools in a menu.");
  let online = true;
  let connection: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/sync$/, (socket) => {
    if (!online) return socket.close();
    socket.connectToServer();
    connection = socket;
  });
  await openSpaceOfItsOwn(page);
  const task = await addTask(page, `Offline ${Date.now()}`);
  await taskRow(page, task).click();
  const menu = pageToolsMenu(page);
  await menu.click();
  await expect(page.getByRole("menuitem", { name: "Add text" })).toBeVisible();
  await menu.click();

  online = false;
  await connection?.close();

  await menu.click();
  await expect(page.getByText("Text can't be changed while offline.")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Add text" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Stick something here" })).toBeVisible();
});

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

  await choosePageTool(page, "Add text");
  await expect(page.getByText("Tap the page where the text goes.")).toBeVisible();
  const paper = await boxOf(sheet);
  await page.mouse.click(paper.x + paper.width * 0.6, paper.y + paper.height * 0.3);
  await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
  await page.keyboard.type("# Seed swap");
  await page.keyboard.press("Enter");
  await page.keyboard.type("At the church hall, from 10 till 12");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- tomato seeds, the cherry ones");
  await done(page);
  const swap = textGroupNamed(page, /^Seed swap/);
  const typed = await boxOf(swap);
  const scale = typed.height / (4 * square);
  expect(typed.width / scale).toBeCloseTo(a4Portrait.width - 2 * notebookPrint.guides.sides, 0);

  await chooseGuides(page, "Lined");

  await choosePageTool(page, "Add text");
  await expect(page.getByText("Tap the page where the text goes.")).toBeVisible();
  const above = await boxOf(swap);
  await page.mouse.click(
    above.x + above.width * 0.2,
    above.y + above.height + 3.5 * square * scale,
  );
  await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
  await page.keyboard.type("Bring envelopes");
  await saveScreenshot(page, testInfo, "text-on-guides-typing");
  await done(page);
  const below = await boxOf(textGroupNamed(page, "Bring envelopes"));
  const first = await boxOf(swap);
  expect(below.x).toBeCloseTo(first.x, 0);
  expect((below.y - first.y) / (square * scale)).toBeCloseTo(7, 1);
  await saveScreenshot(page, testInfo, "text-on-guides");

  await chooseGuides(page, "Grid");
  await swap.click();
  await drag(page, page.getByLabel("Width of the text"), { x: -typed.width / 2, y: 0 });
  await saveScreenshot(page, testInfo, "text-on-guides-narrowed");
  await done(page);
  await expect.poll(async () => (await boxOf(swap)).width).toBeLessThan(typed.width * 0.6);
  const narrowed = await boxOf(swap);
  expect(onGuide(narrowed.width / (square * scale))).toBeLessThan(0.05);

  await drag(page, swap, { x: 1.3 * square * scale, y: 2.4 * square * scale });
  await expect.poll(async () => (await boxOf(swap)).y).toBeGreaterThan(narrowed.y + square * scale);
  const moved = await boxOf(swap);
  expect((moved.x - narrowed.x) / (square * scale)).toBeCloseTo(1, 1);
  expect((moved.y - narrowed.y) / (square * scale)).toBeCloseTo(2, 1);
});
