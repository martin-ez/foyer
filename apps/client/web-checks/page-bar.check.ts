import { expect, type Page, test } from "@playwright/test";
import { layPaper, paperPile } from "./calendar-pages";
import { between, expectAt, type Measure, moveFingersApart, still, zoomTo } from "./fingers";
import { penOn } from "./ink";
import { fingerOn, openCard } from "./moving";
import {
  addNotePage,
  doubleTapTheDesk,
  expectOnFreshPage,
  freshPage,
  newNote,
  notePage,
  openNotebookOf,
  tapThePaper,
} from "./notes";
import { dayTitleInBrowser, describeDayInBrowser, describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import { boxOf, bundleBuildTimeout, lyingStill, openApp, openSpaceOfItsOwn } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

function bar(page: Page, name: "The day's page" | "The notebook") {
  return page.getByRole("toolbar", { name, exact: true });
}

test("lays a day's page beside the Calendar's list under its bar, which holds no tools, but not a week's, gives it the whole width, turns to the next day and brings the list back", async ({
  page,
}, testInfo) => {
  await openApp(page);
  await openCard(page, "Calendar");
  const title = page.getByRole("heading");
  const list = page.getByRole("list", { name: /^Tasks for / });
  await expect(title).toHaveText(await dayTitleInBrowser(page, 0));

  if (testInfo.project.name === "phone") {
    await expect(list).toBeVisible();
    await expect(bar(page, "The day's page")).toHaveCount(0);
    await page.getByRole("button", { name: "Next day" }).click();
    await expect(list).toBeVisible();
    await layPaper(page, "Day page");
    await expect(list).toBeHidden();
    await expect(bar(page, "The day's page")).toHaveCount(0);
    return;
  }

  const dayBar = bar(page, "The day's page");
  await expect(dayBar).toBeVisible();
  await expect(dayBar.getByText("Page", { exact: true })).toBeVisible();
  await expect(dayBar.getByRole("button")).toHaveCount(1);
  await expect(dayBar.getByRole("button", { name: "Give the page the whole width" })).toBeVisible();
  await expect(list).toBeVisible();
  await saveScreenshot(page, testInfo, "page-bar-day");

  await page.getByRole("radio", { name: "Week" }).click();
  await expect(dayBar).toHaveCount(0);
  await expect(
    page.getByLabel(await describeWeekInBrowser(page, 0), { exact: true }),
  ).toBeVisible();
  await page.getByRole("radio", { name: "Day" }).click();
  await expect(dayBar).toBeVisible();

  await dayBar.getByRole("button", { name: "Give the page the whole width" }).click();
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the day's page" });
  await expect(bringBack).toBeVisible();
  await expect(list).toBeHidden();
  await expect(dayBar).toHaveCount(0);
  await saveScreenshot(page, testInfo, "page-bar-day-whole-width");

  await page.getByRole("button", { name: "Turn to the next day" }).click();
  await expect(title).toHaveText(await dayTitleInBrowser(page, 1));
  await expect(bringBack).toBeVisible();

  await bringBack.click();
  await expect(list).toBeVisible();
  await expect(dayBar).toBeVisible();
  await expect(bringBack).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Turn to the next day" })).toHaveCount(0);
});

test("lays a notebook's page beside its space's list under a bar that says where it is and turns it, and gives it the whole width with its tools, where its edge and the title's arrows turn it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  const title = `Bar ${Date.now()}`;
  await newNote(page, title);
  await addNotePage(page);
  await expect(notePage(page, title, 2)).toBeVisible();
  await saved(page);

  if (testInfo.project.name === "phone") {
    await expect(bar(page, "The notebook")).toHaveCount(0);
    await page.getByRole("button", { name: "Previous page" }).click();
    await expect(notePage(page, title, 1)).toBeVisible();
    return;
  }

  const bringBack = page.getByRole("button", { name: "Bring the list back beside the notebook" });
  await bringBack.click();
  const notebookBar = bar(page, "The notebook");
  await expect(notebookBar.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "New note" })).toBeHidden();
  await notebookBar.getByRole("button", { name: "Next page" }).click();
  await expect(freshPage(page)).toBeVisible();
  await expect(notebookBar.getByText("Page 3 of 3", { exact: true })).toBeVisible();
  await expect(notebookBar.getByRole("button", { name: "Next page" })).toBeDisabled();
  await notebookBar.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await notebookBar.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(notebookBar.getByText("Page 1 of 3", { exact: true })).toBeVisible();
  await expect(notebookBar.getByRole("button", { name: "Previous page" })).toBeDisabled();
  await saveScreenshot(page, testInfo, "page-bar-notebook");

  await notebookBar.getByRole("button", { name: "Give the notebook the whole width" }).click();
  await expect(bringBack).toBeVisible();
  await expect(notebookBar).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New note" })).toBeVisible();
  await expect(page.getByText("Page 1 of 3", { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "page-bar-notebook-whole-width");

  const turn = page.getByRole("button", { name: "Turn to the next page" });
  await turn.click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  await turn.click();
  await expectOnFreshPage(page);
  await expect(page.getByText("Page 3 of 3", { exact: true })).toBeVisible();
  await expect(turn).toHaveCount(0);
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(page.getByText("Page 1 of 3", { exact: true })).toBeVisible();
  await expect(turn).toBeVisible();

  await bringBack.click();
  await expect(page.getByRole("button", { name: "New note" })).toBeHidden();
  await expect(notebookBar.getByText("Page 1 of 3", { exact: true })).toBeVisible();
  await notebookBar.getByRole("button", { name: "Next page" }).click();
  await expect(notePage(page, title, 2)).toBeVisible();
  await expect(notebookBar.getByText("Page 2 of 3", { exact: true })).toBeVisible();
});

test("puts no tools in a note page's bar beside the list, on an iPad held upright too, nor while text is typed on it, nor in the title row once it has the whole width", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "Phones lay the notebook over the list.");
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  const title = `Tools ${Date.now()}`;
  await newNote(page, title);
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the notebook" });
  await bringBack.click();

  const notebookBar = bar(page, "The notebook");
  const kept = ["Previous page", "Next page", "Give the notebook the whole width"];
  const expectOnlyKept = async () => {
    for (const name of kept) {
      await expect(notebookBar.getByRole("button", { name, exact: true })).toBeVisible();
    }
    await expect(notebookBar.getByRole("button")).toHaveCount(kept.length);
  };
  await expectOnlyKept();
  const held = page.viewportSize();
  await page.setViewportSize({ width: 834, height: 1194 });
  await expectOnlyKept();
  await saveScreenshot(page, testInfo, "page-bar-notebook-upright");
  if (held) await page.setViewportSize(held);

  const sheet = notePage(page, title, 1);
  await lyingStill(notebookBar);
  const barAt = await boxOf(notebookBar);
  await tapThePaper(page, sheet, { x: 0.4, y: 0.6 });
  await page.keyboard.type("Seed trays");
  await expectOnlyKept();
  expect(await boxOf(notebookBar)).toEqual(barAt);
  await saveScreenshot(page, testInfo, "page-bar-notebook-typing");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Seed trays", exact: true })).toBeVisible();

  await notebookBar.getByRole("button", { name: "Give the notebook the whole width" }).click();
  await expect(notebookBar).toHaveCount(0);
  const addPage = page.getByRole("button", { name: "Add page", exact: true });
  await expect(addPage).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Add text|Stick something here)$/ })).toHaveCount(
    0,
  );
  await tapThePaper(page, sheet, { x: 0.4, y: 0.7 });
  await expect(addPage).toBeVisible();
  await saveScreenshot(page, testInfo, "page-bar-notebook-whole-width-typing");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox", { name: "Text" })).toHaveCount(0);
  await saved(page);
});

test("zooms a day's page in steps with two fingers: across the width once past its let-go point, then edge to edge, and back a step at a time", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "A phone's day page is checked on its own.");
  await openApp(page);
  await openCard(page, "Calendar");
  const sheet = page.getByLabel(await describeDayInBrowser(page, 0));
  const list = page.getByRole("list", { name: /^Tasks for / });
  const dayBar = bar(page, "The day's page");
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the day's page" });
  const stripBack = page.getByRole("button", { name: "Lay the day's page back across the width" });
  const stripToEdge = page.getByRole("button", { name: "Lay the day's page back edge to edge" });
  const zoom = hourApart(page);
  await expect(dayBar).toBeVisible();
  const beside = await still(zoom);
  await dayBar.getByRole("button", { name: "Give the page the whole width" }).click();
  await expect(bringBack).toBeVisible();
  const across = await still(zoom);
  await bringBack.click();
  await expect(dayBar).toBeVisible();
  expectAt(await still(zoom), beside);

  await zoomTo(page, sheet, zoom, between(beside, across, 0.2));
  await expect(dayBar).toBeVisible();
  expectAt(await still(zoom), beside);

  await zoomTo(page, sheet, zoom, between(beside, across, 0.5));
  await expect(bringBack).toBeVisible();
  await expect(dayBar).toHaveCount(0);
  await expect(list).toBeHidden();
  expectAt(await still(zoom), across);
  await saveScreenshot(page, testInfo, "page-zoom-day-across");

  const capture = page.getByRole("button", { name: "Capture" });
  await expect(capture).toBeVisible();
  await sheet.dblclick();
  await expect(stripBack).toBeVisible();
  await expect(capture).toHaveCount(0);
  const edge = await still(zoom);
  expect(edge).toBeGreaterThan(across);
  expect((await boxOf(sheet)).width).toBeCloseTo(page.viewportSize()?.width ?? 0);
  await saveScreenshot(page, testInfo, "page-zoom-day-edge");

  await zoomTo(page, sheet, zoom, between(across, edge, 0.5));
  await expect(stripBack).toHaveCount(0);
  expectAt(await still(zoom), across);

  await zoomTo(page, sheet, zoom, between(across, edge, 0.5));
  await expect(stripBack).toBeVisible();
  expectAt(await still(zoom), edge);

  await zoomTo(page, sheet, zoom, edge * 1.5);
  await expect(stripToEdge).toBeVisible();
  expectAt(await still(zoom), edge * 1.5);
  await saveScreenshot(page, testInfo, "page-zoom-day-closer");

  await stripToEdge.click();
  await expect(stripBack).toBeVisible();
  expectAt(await still(zoom), edge);

  await stripBack.click();
  await expect(stripBack).toHaveCount(0);
  await expect(bringBack).toBeVisible();
  await expect(capture).toBeVisible();
  expectAt(await still(zoom), across);

  await zoomTo(page, sheet, zoom, between(beside, across, 0.5));
  await expect(list).toBeVisible();
  await expect(dayBar).toBeVisible();
  await expect(bringBack).toHaveCount(0);
  expectAt(await still(zoom), beside);
});

test("settles a day's page on the step a flick of two fingers carries it towards, and on edge to edge when let go a little past it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "A phone's day page is checked on its own.");
  await openApp(page);
  await openCard(page, "Calendar");
  const sheet = page.getByLabel(await describeDayInBrowser(page, 0));
  const dayBar = bar(page, "The day's page");
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the day's page" });
  const stripBack = page.getByRole("button", { name: "Lay the day's page back across the width" });
  const stripToEdge = page.getByRole("button", { name: "Lay the day's page back edge to edge" });
  const zoom = hourApart(page);
  await expect(dayBar).toBeVisible();
  const beside = await still(zoom);
  await dayBar.getByRole("button", { name: "Give the page the whole width" }).click();
  await expect(bringBack).toBeVisible();
  const across = await still(zoom);
  await bringBack.click();
  await expect(dayBar).toBeVisible();
  expectAt(await still(zoom), beside);

  await moveFingersApart(page, sheet, 60, 60 * (between(beside, across, 0.2) / beside), {
    flick: true,
  });
  await expect(bringBack).toBeVisible();
  expectAt(await still(zoom), across);

  await sheet.dblclick();
  await expect(stripBack).toBeVisible();
  const edge = await still(zoom);
  await zoomTo(page, sheet, zoom, edge * 1.05);
  await expect(stripBack).toBeVisible();
  await expect(stripToEdge).toHaveCount(0);
  expectAt(await still(zoom), edge);
});

test("zooms a day's page with a computer's keys and ⌘ with scroll, moves it by scrolling, by a flick that glides on, by a drag with space held and by its map in the strip, and lays it back from the map", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "A phone has no keys or pointer.");
  await openApp(page);
  await openCard(page, "Calendar");
  const sheet = page.getByLabel(await describeDayInBrowser(page, 0));
  const dayBar = bar(page, "The day's page");
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the day's page" });
  const stripBack = page.getByRole("button", { name: "Lay the day's page back across the width" });
  const stripToEdge = page.getByRole("button", { name: "Lay the day's page back edge to edge" });
  const map = page.getByRole("button", { name: "Where you are on the page" });
  const zoom = hourApart(page);
  const hourDown = async () => (await tenAm(page)).y;
  await expect(dayBar).toBeVisible();
  const beside = await still(zoom);
  const middle = await boxOf(sheet);
  await page.mouse.move(middle.x + middle.width / 2, middle.y + middle.height / 2);

  await page.keyboard.press("Meta+Equal");
  await expect(bringBack).toBeVisible();
  const across = await still(zoom);
  expect(across).toBeGreaterThan(beside);
  await page.keyboard.press("Meta+Equal");
  await expect(stripBack).toBeVisible();
  const edge = await still(zoom);
  expect(edge).toBeGreaterThan(across);
  await page.keyboard.press("Meta+Minus");
  await expect(stripBack).toHaveCount(0);
  expectAt(await still(zoom), across);
  await page.keyboard.press("Control+Equal");
  await expect(stripBack).toBeVisible();
  expectAt(await still(zoom), edge);
  await page.keyboard.press("Meta+Digit0");
  await expect(dayBar).toBeVisible();
  expectAt(await still(zoom), beside);

  await page.keyboard.press("Meta+Equal");
  await page.keyboard.press("Meta+Equal");
  await expect(stripBack).toBeVisible();
  expectAt(await still(zoom), edge);
  const screen = page.viewportSize() ?? { width: 0, height: 0 };
  await page.mouse.move(screen.width / 2, screen.height / 2);
  await page.keyboard.down("Meta");
  for (let turn = 0; turn < 5; turn++) await page.mouse.wheel(0, -60);
  await page.keyboard.up("Meta");
  await expect(stripToEdge).toBeVisible();
  const closer = await still(zoom);
  expect(closer).toBeGreaterThan(edge * 1.1);
  await expect(map).toBeVisible();
  await saveScreenshot(page, testInfo, "page-zoom-day-map");

  const scrolled = await still(hourDown);
  await page.mouse.wheel(0, 200);
  expect(await still(hourDown)).toBeLessThan(scrolled - 50);

  const flicked = await still(hourDown);
  const finger = await fingerOn(page);
  await finger.down({ x: screen.width / 2, y: screen.height * 0.7 });
  for (let move = 1; move <= 5; move++) {
    await finger.move({ x: screen.width / 2, y: screen.height * 0.7 - move * 30 });
  }
  await finger.up();
  expect(await still(hourDown)).toBeLessThan(flicked - 150 - 20);

  const held = await still(hourDown);
  await page.keyboard.down("Space");
  await page.mouse.down();
  await page.mouse.move(screen.width / 2, screen.height / 2 + 150, { steps: 10 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.keyboard.up("Space");
  expect(await still(hourDown)).toBeGreaterThan(held + 100);
  expectAt(await still(zoom), closer);

  const onMap = await boxOf(map);
  const mapped = await still(hourDown);
  await page.mouse.move(onMap.x + onMap.width / 2, onMap.y + onMap.height / 2);
  await page.mouse.down();
  await page.mouse.move(onMap.x + onMap.width / 2, onMap.y + onMap.height, { steps: 5 });
  await page.mouse.up();
  expect(await still(hourDown)).toBeLessThan(mapped - 100);
  expectAt(await still(zoom), closer);

  await map.click();
  await expect(stripToEdge).toHaveCount(0);
  await expect(stripBack).toBeVisible();
  expectAt(await still(zoom), edge);
});

test("makes room once the pen lifts near the edge of a day's page zoomed in, moving it a third of the screen", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "A phone shows ink but doesn't write it.");
  await openApp(page);
  await openCard(page, "Calendar");
  const sheet = page.getByLabel(await describeDayInBrowser(page, 0));
  const stripToEdge = page.getByRole("button", { name: "Lay the day's page back edge to edge" });
  const zoom = hourApart(page);
  await expect(bar(page, "The day's page")).toBeVisible();
  const beside = await still(zoom);
  await sheet.dblclick();
  await expect(
    page.getByRole("button", { name: "Lay the day's page back across the width" }),
  ).toBeVisible();
  const edge = await still(zoom);
  expect(edge).toBeGreaterThan(beside);
  await zoomTo(page, sheet, zoom, edge * 2);
  await expect(stripToEdge).toBeVisible();
  const screen = page.viewportSize() ?? { width: 0, height: 0 };
  const hourAcross = async () => (await tenAm(page)).x;
  const pen = await penOn(page);

  const middle = await still(hourAcross);
  await pen.draw(stroke(screen, 0.4, 0.6));
  await page.waitForTimeout(500);
  expect(await still(hourAcross)).toBeCloseTo(middle, 0);

  await pen.draw(stroke(screen, 0.75, 0.95));
  expect(await still(hourAcross)).toBeLessThan(middle - screen.width / 4);
  expectAt(await still(zoom), edge * 2);
});

test("takes a space's notebook edge to edge with a double tap and back to where it lay, and opens it next time as it was left", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "A phone's notebook is checked on its own.");
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  const notebookBar = bar(page, "The notebook");
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the notebook" });
  const stripBack = page.getByRole("button", { name: "Lay the notebook back across the width" });
  const zoom = headWidth(page, space);
  await expect(bringBack).toBeVisible();
  const across = await still(zoom);

  await bringBack.click();
  await expect(notebookBar).toBeVisible();
  const beside = await still(zoom);
  await zoomTo(page, freshPage(page), zoom, between(beside, across, 0.5));
  await expect(bringBack).toBeVisible();
  await expect(notebookBar).toHaveCount(0);
  expectAt(await still(zoom), across);

  await zoomTo(page, freshPage(page), zoom, between(beside, across, 0.5));
  await expect(notebookBar).toBeVisible();
  expectAt(await still(zoom), beside);

  await doubleTapTheDesk(page, freshPage(page));
  await expect(stripBack).toBeVisible();
  await expect(stripBack).toContainText(space);
  const edge = await still(zoom);
  expect(edge).toBeGreaterThan(across);
  await saveScreenshot(page, testInfo, "page-zoom-notebook-edge");

  await page.reload();
  await expect(stripBack).toBeVisible();
  expectAt(await still(zoom), edge);

  await doubleTapTheDesk(page, freshPage(page));
  await expect(stripBack).toHaveCount(0);
  await expect(bringBack).toBeVisible();
  expectAt(await still(zoom), across);
});

test("spreads a day's page on a phone over the title to the screen's edges, and pinches it back over the list", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone lays the day's page over its list.");
  await openApp(page);
  await openCard(page, "Calendar");
  await layPaper(page, "Day page");
  const sheet = page.getByLabel(await describeDayInBrowser(page, 0));
  const stripBack = page.getByRole("button", { name: "Lay the day's page back over the list" });
  const zoom = hourApart(page);
  const capture = page.getByRole("button", { name: "Capture" });
  const fitted = await still(zoom);
  const laid = await boxOf(sheet);
  await expect(paperPile(page)).toBeVisible();
  await expect(capture).toBeVisible();

  await sheet.dblclick();
  await expect(stripBack).toBeVisible();
  await expect(paperPile(page)).toHaveCount(0);
  await expect(capture).toHaveCount(0);
  const edge = await still(zoom);
  expect(edge).toBeGreaterThan(fitted);
  const spread = await boxOf(sheet);
  expect(spread.y).toBeLessThan(laid.y);
  expect(spread.height).toBeCloseTo(page.viewportSize()?.height ?? 0);
  await saveScreenshot(page, testInfo, "page-zoom-day-edge");

  await zoomTo(page, sheet, zoom, between(fitted, edge, 0.2));
  await expect(stripBack).toHaveCount(0);
  expectAt(await still(zoom), fitted);

  await zoomTo(page, sheet, zoom, between(fitted, edge, 0.6));
  await expect(stripBack).toBeVisible();
  expectAt(await still(zoom), edge);

  await stripBack.click();
  await expect(stripBack).toHaveCount(0);
  await expect(paperPile(page)).toBeVisible();
  await expect(capture).toBeVisible();
  expectAt(await still(zoom), fitted);
});

test("spreads a space's notebook on a phone over its title to the screen's edges and closer, and lays it back a step at a time", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone lays the notebook over its list.");
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  const stripBack = page.getByRole("button", { name: "Lay the notebook back over the list" });
  const zoom = headWidth(page, space);
  const fitted = await still(zoom);

  await doubleTapTheDesk(page, freshPage(page));
  await expect(stripBack).toBeVisible();
  const edge = await still(zoom);
  expect(edge).toBeGreaterThan(fitted);
  const spread = await boxOf(freshPage(page));
  expect(spread.x).toBeCloseTo(0);
  expect(spread.width).toBeCloseTo(page.viewportSize()?.width ?? 0);
  await saveScreenshot(page, testInfo, "page-zoom-notebook-edge");

  await zoomTo(page, freshPage(page), zoom, between(fitted, edge, 0.2));
  await expect(stripBack).toHaveCount(0);
  expectAt(await still(zoom), fitted);
  await expect(page.getByRole("button", { name: "Previous page" })).toBeVisible();

  await zoomTo(page, freshPage(page), zoom, between(fitted, edge, 0.6));
  await expect(stripBack).toBeVisible();
  expectAt(await still(zoom), edge);

  const stripToEdge = page.getByRole("button", { name: "Lay the notebook back edge to edge" });
  await zoomTo(page, freshPage(page), zoom, edge * 1.5);
  await expect(stripToEdge).toBeVisible();
  expectAt(await still(zoom), edge * 1.5);

  await stripToEdge.click();
  await expect(stripBack).toBeVisible();
  expectAt(await still(zoom), edge);

  await stripBack.click();
  await expect(stripBack).toHaveCount(0);
  expectAt(await still(zoom), fitted);
});

function tenAm(page: Page) {
  return boxOf(page.getByText(/^10\sAM$/));
}

function stroke(screen: { width: number; height: number }, from: number, to: number) {
  return Array.from({ length: 20 }, (_, step) => ({
    x: screen.width * (from + ((to - from) * step) / 19),
    y: screen.height * 0.6,
  }));
}

function hourApart(page: Page): Measure {
  const hour = (label: string) => boxOf(page.getByText(new RegExp(`^${label}\\sAM$`)));
  return async () => (await hour("11")).y - (await hour("10")).y;
}

function headWidth(page: Page, space: string): Measure {
  return async () => (await boxOf(page.getByText(new RegExp(`^${space} · `)))).width;
}
