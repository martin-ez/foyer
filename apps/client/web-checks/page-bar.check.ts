import { expect, type Locator, type Page, test } from "@playwright/test";
import { layPaper } from "./calendar-pages";
import { openCard } from "./moving";
import {
  addNotePage,
  chooseGuides,
  expectOnFreshPage,
  freshPage,
  newNote,
  notePage,
  openNotebookOf,
  openSpaceOfItsOwnAsNotebookMember,
} from "./notes";
import { dayTitleInBrowser, describeDayInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import { boxOf, bundleBuildTimeout, openApp } from "./tasks";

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
  const upcoming = page.getByText("Upcoming events", { exact: true });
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
  await expect(upcoming).toBeVisible();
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
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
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
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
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

test("spreads a day's page out of its column with two fingers, leaves it as wide as they do, and pinches it back beside the list", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "Phones have no spread.");
  await openApp(page);
  await openCard(page, "Calendar");
  const sheet = page.getByLabel(await describeDayInBrowser(page, 0));
  const list = page.getByRole("list", { name: /^Tasks for / });
  const dayBar = bar(page, "The day's page");
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the day's page" });
  await expect(dayBar).toBeVisible();
  const beside = await boxOf(sheet);

  await moveFingersApart(page, sheet, 40, 60);
  await expect(bringBack).toBeVisible();
  await expect(dayBar).toHaveCount(0);
  const partway = await stillAfterFingers(sheet);
  expect(partway.width).toBeGreaterThan(beside.width);
  expect(partway.x).toBeLessThan(beside.x);
  await saveScreenshot(page, testInfo, "page-spread-day-partway");

  await moveFingersApart(page, sheet, 40, 160);
  await expect(list).toBeHidden();
  expect((await stillAfterFingers(sheet)).width).toBeGreaterThan(partway.width);

  await moveFingersApart(page, sheet, 200, 20);
  await expect(list).toBeVisible();
  await expect(dayBar).toBeVisible();
  await expect(bringBack).toHaveCount(0);
  const back = await stillAfterFingers(sheet);
  expect(Math.abs(back.x - beside.x)).toBeLessThan(1);
  expect(Math.abs(back.width - beside.width)).toBeLessThan(1);
});

test("pinches a space's notebook from the whole width back beside its list, and spreads it out of its column again with two fingers", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "Phones have no spread.");
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  const sheet = freshPage(page);
  const notebookBar = bar(page, "The notebook");
  const bringBack = page.getByRole("button", { name: "Bring the list back beside the notebook" });
  await expect(bringBack).toBeVisible();

  await moveFingersApart(page, sheet, 200, 20);
  await expect(notebookBar).toBeVisible();
  await expect(bringBack).toHaveCount(0);
  const beside = await stillAfterFingers(sheet);

  await moveFingersApart(page, sheet, 40, 60);
  await expect(bringBack).toBeVisible();
  await expect(notebookBar).toHaveCount(0);
  const partway = await stillAfterFingers(sheet);
  expect(partway.width).toBeGreaterThan(beside.width);
  await saveScreenshot(page, testInfo, "page-spread-notebook-partway");

  await bringBack.click();
  await expect(notebookBar).toBeVisible();
  expect(Math.abs((await stillAfterFingers(sheet)).width - beside.width)).toBeLessThan(1);
});

async function moveFingersApart(page: Page, sheet: Locator, from: number, to: number) {
  const box = await boxOf(sheet);
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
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

async function stillAfterFingers(sheet: Locator) {
  let was = "";
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await boxOf(sheet));
        const still = now === was;
        was = now;
        return still;
      },
      { intervals: [300] },
    )
    .toBe(true);
  return boxOf(sheet);
}
