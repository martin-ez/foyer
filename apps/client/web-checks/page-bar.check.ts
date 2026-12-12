import { expect, type Locator, type Page, test } from "@playwright/test";
import { layPaper, paperPile } from "./calendar-pages";
import { openCard } from "./moving";
import {
  addNotePage,
  chooseGuides,
  expectOnFreshPage,
  freshPage,
  newNote,
  notePage,
  openNotebookOf,
} from "./notes";
import { dayTitleInBrowser, describeDayInBrowser, describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import { boxOf, bundleBuildTimeout, openApp, openSpaceOfItsOwn } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

function bar(page: Page, name: "The day's page" | "The notebook") {
  return page.getByRole("toolbar", { name, exact: true });
}

test("lays a day's page beside the Calendar's list under its bar, which holds its tools, but not a week's, gives it the whole width, turns to the next day and brings the list back", async ({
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
  await expect(dayBar.getByRole("button", { name: "Add text" })).toBeVisible();
  await expect(dayBar.getByRole("button")).toHaveCount(2);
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

test("holds a note page's tools in its bar beside the list, on an iPad held upright too, where its text's tools take the whole bar while text is placed, and in the title row once it has the whole width", async ({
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
  const tools = ["Add text", "Stick something here", "Guides: Blank", "Next page"];
  for (const name of tools) {
    await expect(notebookBar.getByRole("button", { name, exact: true })).toBeVisible();
  }
  const held = page.viewportSize();
  await page.setViewportSize({ width: 834, height: 1194 });
  for (const name of tools) {
    await expect(notebookBar.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await saveScreenshot(page, testInfo, "page-bar-notebook-upright");
  if (held) await page.setViewportSize(held);

  const guides = page.getByRole("radiogroup", { name: "Guides" });
  const guidesMenu = notebookBar.getByRole("button", { name: "Guides: Blank", exact: true });
  await guidesMenu.click();
  await expect(guides).toBeVisible();
  await guidesMenu.click();
  await expect(guides).toBeHidden();
  await chooseGuides(page, "Lined");
  await expect(guides).toBeHidden();
  await expect(
    notebookBar.getByRole("button", { name: "Guides: Lined", exact: true }),
  ).toBeVisible();
  await notebookBar.getByRole("button", { name: "Add text" }).click();
  await expect(notebookBar.getByText("Tap the page where the text goes.")).toBeVisible();
  await expect(notebookBar.getByRole("button", { name: "Next page" })).toHaveCount(0);
  await saveScreenshot(page, testInfo, "page-bar-notebook-placing-text");
  await notebookBar.getByRole("button", { name: "Cancel" }).click();
  await expect(notebookBar.getByRole("button", { name: "Next page" })).toBeVisible();

  await notebookBar.getByRole("button", { name: "Give the notebook the whole width" }).click();
  await expect(notebookBar).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add text" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Guides: Lined", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add text" }).click();
  await expect(page.getByText("Tap the page where the text goes.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add page", exact: true })).toBeHidden();
  await saveScreenshot(page, testInfo, "page-bar-notebook-whole-width-placing-text");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Add page", exact: true })).toBeVisible();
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

  await freshPage(page).dblclick();
  await expect(stripBack).toBeVisible();
  await expect(stripBack).toContainText(space);
  const edge = await still(zoom);
  expect(edge).toBeGreaterThan(across);
  await saveScreenshot(page, testInfo, "page-zoom-notebook-edge");

  await page.reload();
  await expect(stripBack).toBeVisible();
  expectAt(await still(zoom), edge);

  await freshPage(page).dblclick();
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

  await freshPage(page).dblclick();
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

type Measure = () => Promise<number>;

function hourApart(page: Page): Measure {
  const hour = (label: string) => boxOf(page.getByText(new RegExp(`^${label}\\sAM$`)));
  return async () => (await hour("11")).y - (await hour("10")).y;
}

function headWidth(page: Page, space: string): Measure {
  return async () => (await boxOf(page.getByText(new RegExp(`^${space} · `)))).width;
}

async function still(measure: Measure): Promise<number> {
  let was = Number.NaN;
  await expect
    .poll(
      async () => {
        const now = await measure();
        const steady = Math.abs(now - was) < 0.01;
        was = now;
        return steady;
      },
      { intervals: [300] },
    )
    .toBe(true);
  return was;
}

function between(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

function expectAt(now: number, like: number) {
  expect(Math.abs(now - like) / like).toBeLessThan(0.01);
}

async function zoomTo(page: Page, sheet: Locator, measure: Measure, to: number) {
  const now = await measure();
  await moveFingersApart(page, sheet, 60, (60 * to) / now);
}

async function moveFingersApart(page: Page, sheet: Locator, from: number, to: number) {
  const box = await boxOf(sheet);
  const screen = page.viewportSize() ?? { width: box.x + box.width, height: box.y + box.height };
  const shown = {
    left: Math.max(0, box.x),
    top: Math.max(0, box.y),
    right: Math.min(screen.width, box.x + box.width),
    bottom: Math.min(screen.height, box.y + box.height),
  };
  const middle = { x: (shown.left + shown.right) / 2, y: (shown.top + shown.bottom) / 2 };
  const fingers = (apart: number) => [
    { x: middle.x - apart, y: middle.y, id: 1 },
    { x: middle.x + apart, y: middle.y, id: 2 },
  ];
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(from) });
  const steps = 10;
  for (let step = 1; step <= steps; step++) {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: fingers(from + ((to - from) * step) / steps),
    });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
