import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import {
  freshPage,
  notePage,
  stickOnNotebookPage,
  takeOffNotebookPage,
  tapThePaper,
} from "./notes";
import { choosePageTool } from "./pages";
import { saveScreenshot } from "./screenshot";
import { offline, saved, upToDate } from "./sync-status";
import {
  addTask,
  boxOf,
  bundleBuildTimeout,
  closeDetails,
  closeItem,
  createSpaceOfItsOwn,
  detailsOf,
  itemLayer,
  lyingStill,
  openDetails,
  openSpaceOfItsOwn,
  stickerOf,
  taskRow,
  viewTitle,
} from "./tasks";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  space = await openSpaceOfItsOwn(page);
});

async function taskWithOneUnder(page: Page): Promise<{ parent: string; title: string }> {
  const parent = await addTask(page, `Party ${Date.now()}`);
  await taskRow(page, parent).click();
  await openDetails(page, parent);
  const title = `Cake ${Date.now()}`;
  await page.getByLabel("New task under it").fill(title);
  await page.getByRole("button", { name: "Add under it" }).click();
  await saved(page);
  await closeItem(page, parent);
  return { parent, title };
}

async function tapAround(page: Page) {
  await page.mouse.click(4, 4);
}

async function toolsLieInside(layer: Locator): Promise<boolean> {
  const outer = await boxOf(layer);
  const tools = await layer
    .getByRole("button", { name: /^(Add text|Stick something here|This page: .+)$/ })
    .all();
  if (tools.length === 0) return false;
  for (const tool of tools) {
    const inner = await boxOf(tool);
    const inside =
      inner.x >= outer.x &&
      inner.y >= outer.y &&
      inner.x + inner.width <= outer.x + outer.width &&
      inner.y + inner.height <= outer.y + outer.height;
    if (!inside) return false;
  }
  return true;
}

test("opens a task from its row as its page in front of the view, with its tools inside it, and closes back to the view", async ({
  page,
}, testInfo) => {
  const { parent, title } = await taskWithOneUnder(page);

  await taskRow(page, parent).click();

  const layer = itemLayer(page, parent);
  await expect(layer).toBeVisible();
  await expect(layer.getByRole("checkbox", { name: `Done: ${parent}` })).toBeVisible();
  await expect(layer.getByRole("button", { name: `${parent}, No date` })).toBeVisible();
  await expect(layer.getByRole("button", { name: `In ${space}` })).toBeVisible();
  await expect(stickerOf(page, title)).toBeVisible();
  await expect.poll(() => toolsLieInside(layer)).toBe(true);
  await saveScreenshot(page, testInfo, "item-layer");

  await tapAround(page);

  await expect(layer).toBeHidden();
  await expect(viewTitle(page)).toHaveText(space);
  await expect(taskRow(page, parent)).toBeVisible();
});

test("holds a task page's tools in its head, which the text's tools take while text is placed", async ({
  page,
}) => {
  const title = await addTask(page);
  await taskRow(page, title).click();
  const layer = itemLayer(page, title);
  const line = layer.getByRole("button", { name: `${title}, No date` });
  await expect(line).toBeVisible();

  await choosePageTool(layer, "Add text");
  await expect(layer.getByText("Tap the page where the text goes.")).toBeVisible();
  await expect(line).toHaveCount(0);
  await layer.getByRole("button", { name: "Cancel" }).click();
  await expect(line).toBeVisible();
  await expect(layer.getByRole("button", { name: /^(Add text|This page: .+)$/ })).toBeVisible();
});

test("opens a sticker's task on top of the layer it's on, and closes back to that layer", async ({
  page,
}, testInfo) => {
  const { parent, title } = await taskWithOneUnder(page);
  await taskRow(page, parent).click();

  await stickerOf(page, title).click();

  await expect(itemLayer(page, title)).toBeVisible();
  await saveScreenshot(page, testInfo, "item-layers-stacked");

  await page.getByRole("button", { name: `Close ${title}`, exact: true }).click();

  await expect(itemLayer(page, title)).toBeHidden();
  await expect(itemLayer(page, parent)).toBeVisible();
  await tapAround(page);
  await expect(itemLayer(page, parent)).toBeHidden();
  await expect(taskRow(page, title)).toBeVisible();
});

test("grows a sticker's page out of the sticker", async ({ page }) => {
  const { parent, title } = await taskWithOneUnder(page);
  await taskRow(page, parent).click();
  await lyingStill(itemLayer(page, parent));
  const sticker = await boxOf(stickerOf(page, title));
  await page.evaluate((label) => {
    const boxes: { x: number; y: number; width: number }[] = [];
    Object.assign(window, { layerBoxes: boxes });
    const record = () => {
      const layer = document.querySelector(`[role="dialog"][aria-label="${label}"]`);
      if (layer) boxes.push(layer.getBoundingClientRect());
      if (boxes.length < 600) requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  }, title);

  await stickerOf(page, title).click();

  await expect(itemLayer(page, title)).toBeVisible();
  const boxes = await page.evaluate(
    () =>
      (window as unknown as { layerBoxes: { x: number; y: number; width: number }[] }).layerBoxes,
  );
  const first = boxes[0] ?? { x: 0, y: 0, width: 0 };
  expect(Math.abs(first.x - sticker.x)).toBeLessThan(2);
  expect(Math.abs(first.y - sticker.y)).toBeLessThan(2);
  expect(Math.abs(first.width - sticker.width)).toBeLessThan(2);
});

function openInAddress(page: Page): string[] {
  return new URL(page.url()).searchParams.getAll("open");
}

test("keeps the items open in front of a view in its address, so a reload opens them again in their order", async ({
  page,
}, testInfo) => {
  const { parent, title } = await taskWithOneUnder(page);
  await taskRow(page, parent).click();
  await stickerOf(page, title).click();
  await expect(itemLayer(page, title)).toBeVisible();
  await expect.poll(() => openInAddress(page)).toHaveLength(2);

  await page.reload();

  await expect(itemLayer(page, title)).toBeVisible();
  await saveScreenshot(page, testInfo, "item-layers-reloaded");
  await page.getByRole("button", { name: `Close ${title}`, exact: true }).click();
  await expect(itemLayer(page, title)).toBeHidden();
  await expect(itemLayer(page, parent)).toBeVisible();
  await expect.poll(() => openInAddress(page)).toHaveLength(1);
  await tapAround(page);
  await expect(itemLayer(page, parent)).toBeHidden();
  await expect(viewTitle(page)).toHaveText(space);
  await expect.poll(() => openInAddress(page)).toEqual([]);
});

test("opens again only the items the member sees among those the address names", {
  tag: oneViewport,
}, async ({ page }) => {
  const title = await addTask(page);
  await taskRow(page, title).click();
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
  await taskRow(page, title).click();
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
  await taskRow(page, title).click();
  await openDetails(page, title);
  await saveScreenshot(page, testInfo, "item-details");

  await detailsOf(page, title).getByLabel("Date", { exact: true }).fill("2031-03-14");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(
    itemLayer(page, title).getByRole("button", { name: new RegExp(`^${title}, .+ · any time$`) }),
  ).toBeAttached();
  await closeDetails(page, title);
  await itemLayer(page, title)
    .getByText(/ · any time$/)
    .click();
  await expect(detailsOf(page, title).getByLabel("Date", { exact: true })).toHaveValue(
    "2031-03-14",
  );
  await closeItem(page, title);
  await saved(page);
});

test("moves a task to another space from its head", async ({ page }) => {
  const title = await addTask(page);
  const other = await createSpaceOfItsOwn(page);
  await taskRow(page, title).click();

  await itemLayer(page, title)
    .getByRole("button", { name: `In ${space}` })
    .click();
  await page.getByRole("button", { name: `Move to ${other}` }).click();

  await expect(itemLayer(page, title).getByRole("button", { name: `In ${other}` })).toBeVisible();
  await closeItem(page, title);
  await expect(taskRow(page, title)).toBeHidden();
  await saved(page);
});

test("opens a note's sticker as its space's notebook, at the note's first page, which takes typing from a tap on its paper, with no tools around it", async ({
  page,
}, testInfo) => {
  const { parent, title } = await taskWithOneUnder(page);
  await taskRow(page, parent).click();
  await stickerOf(page, title).click();
  await openDetails(page, title);
  await page.getByRole("button", { name: "Turn into a note" }).click();
  await page.getByRole("button", { name: "Turn it into a note" }).click();
  const notebook = page.getByRole("dialog", { name: `${space} notebook`, exact: true });
  await expect(notebook).toBeVisible();
  await saved(page);
  await page.getByRole("button", { name: `Close ${space} notebook`, exact: true }).click();
  await expect(notebook).toBeHidden();

  await page.getByRole("button", { name: `Note: ${title}` }).click();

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
  const title = await addTask(page);
  const sticking = page.getByRole("dialog", { name: "Stick on this page" });
  await stickOnNotebookPage(page, freshPage(page), title);
  await takeOffNotebookPage(page, freshPage(page));

  await taskRow(page, title).click();

  await expect(itemLayer(page, title)).toBeVisible();
  await expect(sticking).toBeHidden();
  await closeItem(page, title);
  await expect(sticking).toBeVisible();
});

test("closes a task's page pulled down far enough, and springs back when let go early", async ({
  page,
}) => {
  const title = await addTask(page);
  await taskRow(page, title).click();
  const layer = itemLayer(page, title);
  await lyingStill(layer);
  const head = layer.getByRole("button", { name: `${title}, No date` });
  const resting = await boxOf(layer);

  await pull(page, await boxOf(head), 40);

  await expect.poll(async () => (await boxOf(layer)).y).toBeCloseTo(resting.y, 0);
  await expect(detailsOf(page, title)).toBeHidden();
  await pull(page, await boxOf(head), (await boxOf(layer)).height * 0.6);

  await expect(layer).toBeHidden();
  await expect(viewTitle(page)).toHaveText(space);
});

async function pull(page: Page, from: { x: number; y: number; width: number }, by: number) {
  const x = from.x + from.width - 4;
  await page.mouse.move(x, from.y + 4);
  await page.mouse.down();
  await page.mouse.move(x, from.y + 4 + by, { steps: 12 });
  await page.mouse.up();
}
