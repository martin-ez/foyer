import { a4Portrait } from "@foyer/shared";
import { expect, type Locator, type Page, test, type WebSocketRoute } from "@playwright/test";
import { notebookPrint } from "../src/design/tokens";
import { oneViewport } from "./browser";
import { expectOnFreshPage, freshPage, noteMenu, openNotebookOf, tapThePaper } from "./notes";
import { saveScreenshot } from "./screenshot";
import { offline, saved } from "./sync-status";
import { boxOf, bundleBuildTimeout, lyingStill, openSpaceOfItsOwn } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

function caret(page: Page): Locator {
  return page.getByRole("textbox", { name: "Text" });
}

async function openFreshPage(page: Page): Promise<Locator> {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  return freshPage(page);
}

test("puts the caret at the margin of the row a tap on a notebook page's paper falls on, makes nothing until something is typed, and moves on at the next tap", async ({
  page,
}, testInfo) => {
  const sheet = await openFreshPage(page);
  const { sides, apart } = notebookPrint.guides;

  await tapThePaper(page, sheet, { x: 0.7, y: 0.4 });
  const waits = await boxOf(caret(page));
  const margin = waits.x;
  await expect(page.getByRole("button", { name: /^Add a line below/ })).toHaveCount(1);
  await saveScreenshot(page, testInfo, "notebook-caret-waits");
  await tapThePaper(page, sheet, { x: 0.5, y: 0.5 });
  const lower = await boxOf(caret(page));
  expect(lower.x).toBeCloseTo(margin, 0);
  expect(lower.y).toBeGreaterThan(waits.y);
  await expect(page.getByRole("button", { name: /^Add a line below/ })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(caret(page)).toHaveCount(0);
  await expectOnFreshPage(page);

  await tapThePaper(page, sheet, { x: 0.3, y: 0.35 });
  expect((await boxOf(caret(page))).x).toBeCloseTo(margin, 0);
  await page.keyboard.type("Seed trays");
  await tapThePaper(page, sheet, { x: 0.6, y: 0.55 });
  const trays = page.getByRole("button", { name: "Seed trays", exact: true });
  await expect(trays).toBeVisible();
  await expect(caret(page)).toHaveValue("");
  expect((await boxOf(caret(page))).x).toBeCloseTo(margin, 0);
  await page.keyboard.type("Compost");
  await saveScreenshot(page, testInfo, "notebook-typing");
  await page.keyboard.press("Escape");
  await expect(caret(page)).toHaveCount(0);
  const compost = page.getByRole("button", { name: "Compost", exact: true });
  await expect(compost).toBeVisible();
  await expect(noteMenu(page)).toBeEnabled();

  const first = await boxOf(trays);
  const second = await boxOf(compost);
  const scale = first.width / (a4Portrait.width - 2 * sides);
  expect(second.x).toBeCloseTo(first.x, 0);
  expect(second.width).toBeCloseTo(first.width, 0);
  const rows = (second.y - first.y) / (apart * scale);
  expect(rows).toBeGreaterThan(1);
  expect(Math.abs(rows - Math.round(rows))).toBeLessThan(0.05);
  await saved(page);
});

test(
  "says a tap on a notebook page's paper can't put text there while offline",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    let online = true;
    let connection: WebSocketRoute | undefined;
    await page.routeWebSocket(/\/sync$/, (socket) => {
      if (!online) return socket.close();
      socket.connectToServer();
      connection = socket;
    });
    const sheet = await openFreshPage(page);

    online = false;
    await connection?.close();
    await offline(page);
    await lyingStill(sheet);
    const paper = await boxOf(sheet);
    await page.mouse.click(paper.x + paper.width * 0.4, paper.y + paper.height * 0.4);

    await expect(page.getByText("Text can't be changed while offline.")).toBeVisible();
    await expect(caret(page)).toHaveCount(0);
    await saveScreenshot(page, testInfo, "notebook-tap-offline");
  },
);
