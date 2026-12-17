import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { openToday } from "./calendar-pages";
import { captureField, captureSheet, closeCapture, openCapture } from "./capture";
import { newNote, openNotebookOf } from "./notes";
import { saveScreenshot } from "./screenshot";
import { saved, upToDate } from "./sync-status";
import {
  addDatedTask,
  addTask,
  boxOf,
  bundleBuildTimeout,
  closeItem,
  dayInBrowser,
  itemLayer,
  listLines,
  lyingStill,
  openFromList,
  openSpace,
  openSpaceOfItsOwn,
  openTaskDetails,
  sameMemberOnAnotherDevice,
  taskLine,
  todayInBrowser,
} from "./tasks";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 90_000);
  space = await openSpaceOfItsOwn(page);
});

function namesIn(page: Page, list: string) {
  return page.getByRole("list", { name: list }).getByRole("listitem").allTextContents();
}

function caretField(page: Page) {
  return page.getByRole("textbox").and(page.locator(":focus"));
}

async function drawnStill(shown: Locator) {
  let was: Buffer | null = null;
  await expect
    .poll(
      async () => {
        const now = await shown.screenshot();
        const still = was?.equals(now) ?? false;
        was = now;
        return still;
      },
      { intervals: [200] },
    )
    .toBe(true);
}

test("opens a new space with the caret in its first line, its hint gone at the first letter", async ({
  page,
}, testInfo) => {
  const hint = "Write a task, a note to the household, or # for a heading.";
  await expect(caretField(page)).toHaveAttribute("placeholder", hint);
  await saveScreenshot(page, testInfo, "new-space-list");

  await page.keyboard.type("Seeds to buy");

  await expect(caretField(page)).toHaveValue("Seeds to buy");
  await saved(page);
  expect(await listLines(page, space)).toEqual(["Seeds to buy"]);
});

test("writes a list as one document, its headings, text and tasks typed in place, kept after a reload and on another device, a task counting the subtasks done", async ({
  page,
}, testInfo) => {
  await page.keyboard.type("Everything for the garden this year.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("# Spring planting");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Order bulbs");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Build the raised bed");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Measure the east bed");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.type("# Jobs before winter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Fix the fence panel");
  await page.keyboard.press("Enter");
  await page.keyboard.type("### Tools");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Oil the mower");

  const written = [
    "Everything for the garden this year.",
    "Spring planting",
    "[ ] Order bulbs",
    "[ ] Build the raised bed",
    "[ ] Measure the east bed",
    "Jobs before winter",
    "[ ] Fix the fence panel",
    "Tools",
    "[ ] Oil the mower",
  ];
  await expect.poll(() => listLines(page, space)).toEqual(written);
  const raised = await taskLine(page, "Build the raised bed").boundingBox();
  const measure = await taskLine(page, "Measure the east bed").boundingBox();
  expect(measure?.x).toBeGreaterThan(raised?.x ?? 0);
  await page.keyboard.press("Escape");
  await saved(page);
  await saveScreenshot(page, testInfo, "space-list-document");

  const other = await sameMemberOnAnotherDevice(page, space);
  await expectOnAnotherDevice.poll(() => listLines(other, space)).toEqual(written);
  await page.reload();
  await upToDate(page);
  await openSpace(page, space);
  await expect.poll(() => listLines(page, space)).toEqual(written);

  await expect(page.getByLabel("0 of 1 subtasks done", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Done: Measure the east bed" }).click();
  await expect(page.getByLabel("1 of 1 subtasks done", { exact: true })).toBeVisible();
});

test("ticks a task in its place, and opens it from its line", async ({ page }, testInfo) => {
  await page.keyboard.type("Water the plants");
  await page.keyboard.press("Enter");
  await page.keyboard.type("[ ] Feed the cat");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Take the bins out");
  await page.keyboard.press("Escape");
  await saved(page);

  const ticked = page.getByRole("checkbox", { name: "Done: Feed the cat", exact: true });
  await ticked.click();

  await expect
    .poll(() => listLines(page, space))
    .toEqual(["Water the plants", "[x] Feed the cat", "[ ] Take the bins out"]);
  await saved(page);
  await drawnStill(page.getByRole("listitem").filter({ has: ticked }));
  await saveScreenshot(page, testInfo, "space-list-ticked");

  await openFromList(page, "Take the bins out");
  await expect(itemLayer(page, "Take the bins out")).toBeVisible();
  await closeItem(page, "Take the bins out");
});

test("adds a task at the end of its space's list, and won't add a blank one", async ({
  page,
}, testInfo) => {
  await openCapture(page);
  const add = captureSheet(page).getByRole("button", { name: "Add", exact: true });
  await expect(add).toBeDisabled();
  await captureField(page).fill("   ");
  await expect(add).toBeDisabled();
  await closeCapture(page);

  const first = await addTask(page, `Water the plants ${Date.now()}`);
  const second = await addTask(page, `Feed the cat ${Date.now()}`);

  await expect.poll(() => listLines(page, space)).toEqual([`[ ] ${first}`, `[ ] ${second}`]);
  await saveScreenshot(page, testInfo, "space-list");
});

test("adds a task from the foot of its list, leaving none when nothing is typed in it", async ({
  page,
}, testInfo) => {
  await page.keyboard.type("[ ] Water the plants");
  await page.keyboard.press("Escape");
  await saved(page);
  const foot = page
    .getByRole("list", { name: space })
    .getByRole("button", { name: "New task", exact: true });

  await foot.click();

  await expect(caretField(page)).toHaveValue("");
  await expect.poll(() => listLines(page, space)).toEqual(["[ ] Water the plants", "[ ] "]);
  await saveScreenshot(page, testInfo, "space-list-new-task");
  await page.keyboard.press("Escape");
  await expect.poll(() => listLines(page, space)).toEqual(["[ ] Water the plants"]);

  await foot.click();
  await page.keyboard.type("Feed the cat");
  await page.keyboard.press("Escape");
  await saved(page);
  await page.reload();
  await upToDate(page);
  await expect
    .poll(() => listLines(page, space))
    .toEqual(["[ ] Water the plants", "[ ] Feed the cat"]);
});

test(
  "keeps a task holding more than its title a task, its menu saying what it holds",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    const later = await dayInBrowser(page, 3);
    const dated = await addDatedTask(page, later.date);

    await taskLine(page, dated).hover();
    await page.getByRole("button", { name: `Move ${dated}, or open its menu` }).click();

    const turn = page
      .getByRole("menu", { name: "This line" })
      .getByRole("menuitem", { name: "Turn into" });
    await expect(turn).toBeDisabled();
    await expect(turn).toContainText("It has a date");
    await saveScreenshot(page, testInfo, "space-list-task-kept");
  },
);

test("moves a task up its list with ⌥↑, where it stays after a reload and on another device", async ({
  page,
}) => {
  const first = await addTask(page, `Water the plants ${Date.now()}`);
  const second = await addTask(page, `Feed the cat ${Date.now()}`);
  const other = await sameMemberOnAnotherDevice(page, space);

  await taskLine(page, second).click();
  await page.keyboard.press("Alt+ArrowUp");

  const moved = [`[ ] ${second}`, `[ ] ${first}`];
  await expect.poll(() => listLines(page, space)).toEqual(moved);
  await saved(page);
  await expectOnAnotherDevice.poll(() => listLines(other, space)).toEqual(moved);
  await page.reload();
  await upToDate(page);
  await openSpace(page, space);
  await expect.poll(() => listLines(page, space)).toEqual(moved);
});

test(
  "lifts a task by its grip with the task under it, and it lands where the lines part, kept after a reload",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    await page.keyboard.type("[ ] Party");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.type("Cake");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.type("Bins out");
    const typed = ["[ ] Party", "[ ] Cake", "[ ] Bins out"];
    await expect.poll(() => listLines(page, space)).toEqual(typed);
    await saved(page);
    const row = (await boxOf(taskLine(page, "Bins out"))).height;

    await taskLine(page, "Party").hover();
    const handle = page.getByRole("button", { name: "Move Party, or open its menu" });
    await lyingStill(handle);
    const grip = await boxOf(handle);
    const at = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x, at.y + row * 2.2, { steps: 10 });
    await saveScreenshot(page, testInfo, "space-list-task-lifted");
    await page.mouse.up();

    const landed = ["[ ] Bins out", "[ ] Party", "[ ] Cake"];
    await expect.poll(() => listLines(page, space)).toEqual(landed);
    await saved(page);
    await page.reload();
    await upToDate(page);
    await openSpace(page, space);
    await expect.poll(() => listLines(page, space)).toEqual(landed);
    const leftOf = async (title: string) => (await boxOf(taskLine(page, title))).x;
    expect(await leftOf("Cake")).toBeGreaterThan(await leftOf("Party"));
  },
);

test("lists a note holding tasks at its place, which opens it", async ({ page }, testInfo) => {
  const first = await addTask(page, `Water the plants ${Date.now()}`);
  const cake = await addTask(page, `Order the cake ${Date.now()}`);
  const ideas = `Party ideas ${Date.now()}`;
  await openNotebookOf(page, space);
  await newNote(page, ideas);
  await openSpace(page, space);
  await openTaskDetails(page, cake);
  await page.getByLabel("Put it under another task").fill(ideas);
  await page.getByRole("button", { name: `Put under “${ideas}”` }).click();
  await expect(page.getByText(`Under “${ideas}”`)).toBeVisible();
  await closeItem(page, cake);

  await expect.poll(() => listLines(page, space)).toEqual([`[ ] ${first}`, ideas, `[ ] ${cake}`]);
  await expect(
    page
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: `Note: ${ideas}` }) }),
  ).toContainText("Note · 1 page");
  await saved(page);
  await saveScreenshot(page, testInfo, "note-in-space-list");
});

test("lists a space's tasks for today in Today in the order of its list", {
  tag: oneViewport,
}, async ({ page }) => {
  const today = await todayInBrowser(page);
  const first = await addTask(page, `Water the plants ${Date.now()}`);
  const second = await addTask(page, `Feed the cat ${Date.now()}`);
  for (const title of [first, second]) {
    await openTaskDetails(page, title);
    await page.getByLabel("Date", { exact: true }).fill(today);
    await page.getByRole("button", { name: "Save" }).click();
    await closeItem(page, title);
  }
  await taskLine(page, second).click();
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => listLines(page, space)).toEqual([`[ ] ${second}`, `[ ] ${first}`]);
  await saved(page);

  await openToday(page);

  const names = await namesIn(page, "Tasks");
  const at = (title: string) => names.findIndex((name) => name.startsWith(title));
  expect(at(second)).toBeGreaterThanOrEqual(0);
  expect(at(first)).toBe(at(second) + 1);
});
