import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { holdToLift } from "../src/design/tokens";
import { oneViewport } from "./browser";
import { openToday } from "./calendar-pages";
import { fingerOn, middleOf, onPhone } from "./moving";
import { notePage, tapThePaper } from "./notes";
import { saveScreenshot } from "./screenshot";
import { offline, saved, upToDate } from "./sync-status";
import {
  addDatedTask,
  addTask,
  boxOf,
  bundleBuildTimeout,
  closeDetails,
  closeItem,
  createSpaceOfItsOwn,
  detailsOf,
  documentLine,
  expectHandleWhole,
  expectTaskDay,
  itemLayer,
  lyingStill,
  openDetails,
  openFromDocument,
  openFromList,
  openInAddress,
  openSpaceOfItsOwn,
  pickTaskWhen,
  taskRow,
  todayInBrowser,
  viewTitle,
} from "./tasks";
import { showTouchKeyboard } from "./touch-keyboard";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  space = await openSpaceOfItsOwn(page);
});

async function typeIn(page: Page, title: string, tasks: readonly string[], words: string) {
  const layer = itemLayer(page, title);
  await layer.getByRole("textbox", { name: "Task" }).first().click();
  for (const task of tasks) {
    await page.keyboard.type(task);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Enter");
  await page.keyboard.type(words);
  await expect(await documentLine(page, title, words)).toBeVisible();
  await page.keyboard.press("Escape");
  await saved(page);
}

async function taskWithOneUnder(page: Page): Promise<{ parent: string; title: string }> {
  const parent = await addTask(page, `Party ${Date.now()}`);
  const title = `Cake ${Date.now()}`;
  await openFromList(page, parent);
  await typeIn(page, parent, [title], "Gran brings the candles");
  await closeItem(page, parent);
  return { parent, title };
}

test("opens a task from its row as its document in front of the view, with no page or its tools, and closes back to the view", async ({
  page,
}, testInfo) => {
  const { parent, title } = await taskWithOneUnder(page);

  await openFromList(page, parent);

  const layer = itemLayer(page, parent);
  await expect(layer).toBeVisible();
  await expect(layer.getByRole("checkbox", { name: `Done: ${parent}` })).toBeVisible();
  await expect(
    layer.getByRole("button", { name: `${parent}, No date · add details` }),
  ).toBeVisible();
  await expect(layer.getByRole("button", { name: `In ${space}` })).toBeVisible();
  await expect(await documentLine(page, parent, title)).toBeVisible();
  await expect(await documentLine(page, parent, "Gran brings the candles")).toBeVisible();
  await expect(layer.getByRole("button", { name: /^(Add text|This page: .+)$/ })).toHaveCount(0);
  await saveScreenshot(page, testInfo, "item-document");

  await layer.getByRole("button", { name: `Close ${parent}`, exact: true }).click();

  await expect(layer).toBeHidden();
  await expect(viewTitle(page)).toHaveText(space);
  await expect(taskRow(page, parent)).toBeVisible();
});

test("lies on the whole screen of a phone, and in the middle of a wide one", async ({ page }) => {
  const title = await addTask(page);
  await openFromList(page, title);
  const layer = itemLayer(page, title);
  await lyingStill(layer);

  const box = await boxOf(layer);
  const screen = page.viewportSize() ?? { width: 0, height: 0 };
  if (test.info().project.name === "phone") {
    expect(box).toEqual({ x: 0, y: 0, width: screen.width, height: screen.height });
  } else {
    expect(Math.abs(box.x + box.width / 2 - screen.width / 2)).toBeLessThan(1);
    expect(box.height).toBeLessThan(screen.height);
  }
});

test("opens a task under one on top of its document, saying what it's under, which goes back to it", async ({
  page,
}, testInfo) => {
  const { parent, title } = await taskWithOneUnder(page);
  await openFromList(page, parent);
  await lyingStill(itemLayer(page, parent));
  const under = await boxOf(itemLayer(page, parent));

  await openFromDocument(page, parent, title);

  const top = itemLayer(page, title);
  await lyingStill(top);
  if (test.info().project.name === "ipad") {
    const box = await boxOf(top);
    expect(box.x).toBeGreaterThan(under.x);
    expect(box.y).toBeGreaterThan(under.y);
    expect(box.width).toBeCloseTo(under.width, 0);
  }
  await saveScreenshot(page, testInfo, "item-documents-stacked");

  await top.getByRole("button", { name: `Under ${parent}` }).click();

  await expect(top).toBeHidden();
  await expect(itemLayer(page, parent)).toBeVisible();
  await closeItem(page, parent);
  await expect(taskRow(page, parent)).toBeVisible();
});

test("opens a task under one from the strip over a touch keyboard, which offers Open on no text line", async ({
  page,
}) => {
  const { parent, title } = await taskWithOneUnder(page);
  await openFromList(page, parent);
  await lyingStill(itemLayer(page, parent));
  await (await documentLine(page, parent, "Gran brings the candles")).click();
  await showTouchKeyboard(page, onPhone(page) ? 300 : 360);
  const strip = page.getByRole("toolbar", { name: "Typing" });
  await expect(strip).toBeVisible();
  await expect(strip.getByRole("button", { name: "Open" })).toBeHidden();

  await (await documentLine(page, parent, title)).click();
  await strip.getByRole("button", { name: "Open" }).click();

  await expect(itemLayer(page, title)).toBeVisible();
});

test("ticks a task under one from its document", async ({ page }) => {
  const { parent, title } = await taskWithOneUnder(page);
  await openFromList(page, parent);
  const layer = itemLayer(page, parent);

  await layer.getByRole("checkbox", { name: `Done: ${title}` }).click();

  await expect(layer.getByRole("checkbox", { name: `Done: ${title}` })).toBeChecked();
  await expect(await documentLine(page, parent, title)).toBeVisible();
  await saved(page);
});

test("shows a line's + and grip whole on a task's document to a mouse, with its menu whole on the screen", async ({
  page,
}, testInfo) => {
  const { parent } = await taskWithOneUnder(page);
  await openFromList(page, parent);
  const layer = itemLayer(page, parent);
  await lyingStill(layer);

  const words = "Gran brings the candles";
  await expectHandleWhole(page, await documentLine(page, parent, words), words, layer);
  await saveScreenshot(page, testInfo, "item-document-handle");
});

test("keeps the items open in front of a view in its address, so a reload opens them again in their order", async ({
  page,
}) => {
  const { parent, title } = await taskWithOneUnder(page);
  await openFromList(page, parent);
  await openFromDocument(page, parent, title);
  await expect.poll(() => openInAddress(page)).toHaveLength(2);

  await page.reload();

  await expect(itemLayer(page, title)).toBeVisible();
  await page.getByRole("button", { name: `Close ${title}`, exact: true }).click();
  await expect(itemLayer(page, title)).toBeHidden();
  await expect(itemLayer(page, parent)).toBeVisible();
  await expect.poll(() => openInAddress(page)).toHaveLength(1);
  await closeItem(page, parent);
  await expect(viewTitle(page)).toHaveText(space);
  await expect.poll(() => openInAddress(page)).toEqual([]);
});

test("opens again only the items the member sees among those the address names", {
  tag: oneViewport,
}, async ({ page }) => {
  const title = await addTask(page);
  await openFromList(page, title);
  await expect(itemLayer(page, title)).toBeVisible();
  await expect.poll(() => openInAddress(page)).toHaveLength(1);
  const [opened = ""] = openInAddress(page);
  const address = new URL(page.url());
  address.searchParams.set("open", randomUUID());
  address.searchParams.append("open", opened);

  await page.goto(address.toString());

  await expect(itemLayer(page, title)).toBeVisible();
  await expect.poll(() => openInAddress(page)).toEqual([opened]);
  await closeItem(page, title);
  await expect(taskRow(page, title)).toBeVisible();
});

test("keeps the items the address names while the household can't be reached, and opens them once it can", {
  tag: oneViewport,
}, async ({ page }) => {
  let online = true;
  let refused = 0;
  await page.routeWebSocket(/\/sync$/, (socket) => {
    if (online) return socket.connectToServer();
    refused += 1;
    socket.close();
  });
  const title = await addTask(page);
  await openFromList(page, title);
  await expect(itemLayer(page, title)).toBeVisible();
  await expect.poll(() => openInAddress(page)).toHaveLength(1);
  const opened = openInAddress(page);
  online = false;

  await page.reload();

  await expect.poll(() => refused, { timeout: bundleBuildTimeout }).toBeGreaterThan(0);
  await offline(page);
  expect(openInAddress(page)).toEqual(opened);
  online = true;
  await upToDate(page, 40_000);
  await expect(itemLayer(page, title)).toBeVisible();
  expect(openInAddress(page)).toEqual(opened);
});

test("changes a task's details from its head, and opens them again from its date", async ({
  page,
}, testInfo) => {
  const title = await addTask(page);
  await openFromList(page, title);
  await openDetails(page, title);
  await saveScreenshot(page, testInfo, "item-details");

  await pickTaskWhen(page, "2031-03-14");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(
    itemLayer(page, title).getByRole("button", { name: new RegExp(`^${title}, .+ · any time$`) }),
  ).toBeAttached();
  await closeDetails(page, title);
  await itemLayer(page, title)
    .getByText(/ · any time$/)
    .click();
  await expectTaskDay(page, "2031-03-14");
  await closeItem(page, title);
  await saved(page);
});

test("moves a task to another space from its head", async ({ page }) => {
  const title = await addTask(page);
  const other = await createSpaceOfItsOwn(page);
  await openFromList(page, title);

  await itemLayer(page, title)
    .getByRole("button", { name: `In ${space}` })
    .click();
  await page.getByRole("button", { name: `Move to ${other}` }).click();

  await expect(itemLayer(page, title).getByRole("button", { name: `In ${other}` })).toBeVisible();
  await closeItem(page, title);
  await expect(taskRow(page, title)).toBeHidden();
  await saved(page);
});

test("opens a note in a task's document as its space's notebook, at the note's first page, which takes typing from a tap on its paper, with no tools around it", async ({
  page,
}, testInfo) => {
  const { parent, title } = await taskWithOneUnder(page);
  await openFromList(page, parent);
  await openFromDocument(page, parent, title);
  await openDetails(page, title);
  await page.getByRole("button", { name: "Turn into a note" }).click();
  await page.getByRole("button", { name: "Turn it into a note" }).click();
  const notebook = page.getByRole("dialog", { name: `${space} notebook`, exact: true });
  await expect(notebook).toBeVisible();
  await saved(page);
  await page.getByRole("button", { name: `Close ${space} notebook`, exact: true }).click();
  await expect(notebook).toBeHidden();

  await itemLayer(page, parent)
    .getByRole("button", { name: `Note: ${title}` })
    .click();

  await expect(notebook).toBeVisible();
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(
    notebook.getByRole("button", { name: /^(Add text|Stick something here|This page: .+)$/ }),
  ).toHaveCount(0);
  await tapThePaper(page, notePage(page, title, 1), { x: 0.4, y: 0.6 });
  await expect(notebook.getByRole("textbox", { name: "Text" })).toBeFocused();
  await saveScreenshot(page, testInfo, "notebook-layer");
});

test("hides the view's sheet while an item is open in front of it, and shows it again once it closes", async ({
  page,
}) => {
  test.skip(
    test.info().project.name !== "ipad",
    "Only a wide screen leaves the rows beside a sheet",
  );
  const today = await todayInBrowser(page);
  const moving = await addDatedTask(page, today);
  const title = await addDatedTask(page, today, { title: `Call the plumber ${Date.now()}` });
  await openToday(page);
  const tasks = page.getByRole("list", { name: "Tasks" });
  await tasks
    .getByRole("listitem")
    .filter({ hasText: moving })
    .getByRole("button", { name: `In ${space}` })
    .click();
  const sheet = page.getByRole("dialog", { name: `Move “${moving}”` });
  await expect(sheet).toBeVisible();

  await tasks.getByRole("button", { name: new RegExp(`^${title}`) }).click();

  await expect(itemLayer(page, title)).toBeVisible();
  await expect(sheet).toBeHidden();
  await closeItem(page, title);
  await expect(sheet).toBeVisible();
});

test("closes a task's document pulled down far enough, and springs back when let go early", async ({
  page,
}) => {
  const title = await addTask(page);
  await openFromList(page, title);
  const layer = itemLayer(page, title);
  await lyingStill(layer);
  const head = layer.getByRole("button", { name: `${title}, No date · add details` });
  const resting = await boxOf(layer);

  await pull(page, await boxOf(head), 40);

  await expect.poll(async () => (await boxOf(layer)).y).toBeCloseTo(resting.y, 0);
  await expect(detailsOf(page, title)).toBeHidden();
  await pull(page, await boxOf(head), (await boxOf(layer)).height * 0.6);

  await expect(layer).toBeHidden();
  await expect(viewTitle(page)).toHaveText(space);
});

test("moves a line held in a phone's document down without pulling the document, which a quick pull from its lines closes", async ({
  page,
}) => {
  test.skip(!onPhone(page), "Only a phone's document is pulled down from its lines.");
  const title = await addTask(page, `Shop ${Date.now()}`);
  await openFromList(page, title);
  const layer = itemLayer(page, title);
  await lyingStill(layer);
  await layer.getByRole("textbox", { name: "Task" }).click();
  for (const words of ["- Milk", "Eggs", "Oats"]) {
    await page.keyboard.type(words);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Escape");
  const bullets = layer.getByRole("textbox", { name: "Bulleted item" });
  const words = () =>
    bullets.evaluateAll((fields) => fields.map((field) => (field as HTMLTextAreaElement).value));
  await expect.poll(words).toEqual(["Milk", "Eggs", "Oats"]);
  const resting = await boxOf(layer);

  const milk = await boxOf(bullets.first());
  const held = middleOf(milk);
  const finger = await fingerOn(page);
  await finger.down(held);
  await page.waitForTimeout(holdToLift + 200);
  for (let step = 1; step <= 10; step++) {
    await finger.move({ x: held.x, y: held.y + (milk.height * 2.2 * step) / 10 });
  }
  await finger.up();

  await expect.poll(words).toEqual(["Eggs", "Oats", "Milk"]);
  await expect.poll(async () => (await boxOf(layer)).y).toBeCloseTo(resting.y, 0);
  const eggs = middleOf(await boxOf(bullets.first()));
  await finger.down(eggs);
  for (let step = 1; step <= 12; step++) {
    await finger.move({ x: eggs.x, y: eggs.y + (resting.height * 0.6 * step) / 12 });
  }
  await finger.up();
  await expect(layer).toBeHidden();
});

async function pull(page: Page, from: { x: number; y: number; width: number }, by: number) {
  const x = from.x + from.width - 4;
  await page.mouse.move(x, from.y + 4);
  await page.mouse.down();
  await page.mouse.move(x, from.y + 4 + by, { steps: 12 });
  await page.mouse.up();
}
