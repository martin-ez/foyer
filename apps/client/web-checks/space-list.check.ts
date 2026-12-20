import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { openToday } from "./calendar-pages";
import { captureField, captureSheet, closeCapture, openCapture } from "./capture";
import { onPhone } from "./moving";
import { newNote, openNotebookOf } from "./notes";
import { openFoyerAgain } from "./pages";
import { saveScreenshot } from "./screenshot";
import { saved, upToDate } from "./sync-status";
import {
  addDatedTask,
  addTask,
  addUnderOpenTask,
  boxOf,
  bundleBuildTimeout,
  clickWords,
  closeItem,
  dayInBrowser,
  documentLine,
  itemLayer,
  listLines,
  lyingStill,
  openFromList,
  openSpace,
  openSpaceOfItsOwn,
  openTaskDetails,
  pickTaskWhen,
  sameMemberOnAnotherDevice,
  taskLine,
  taskRow,
  todayInBrowser,
} from "./tasks";
import { showTouchKeyboard } from "./touch-keyboard";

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

function lineOf(page: Page, kind: string) {
  return page
    .getByRole("list", { name: space })
    .getByRole("textbox", { name: kind, exact: true })
    .first();
}

function caretOf(field: Locator) {
  return field.evaluate((node) => (node as HTMLTextAreaElement).selectionStart);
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

test("writes a list as one document, its headings, text and tasks typed in place, kept after a reload and on another device", async ({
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
});

test("folds a heading's section away, says what's left to do under it, and keeps the fold after a reload", async ({
  page,
}, testInfo) => {
  await page.keyboard.type("# Jobs before winter");
  await page.keyboard.press("Enter");
  for (const task of ["Fix the fence panel", "Book the skip"]) {
    await page.keyboard.type(task);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.type("### Tools");
  await page.keyboard.press("Enter");
  for (const task of ["Sharpen the shears", "Oil the mower"]) {
    await page.keyboard.type(task);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.type("# Ideas");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("Ask next door how deep their pond is.");
  await page.keyboard.press("Escape");
  await saved(page);
  const written = await listLines(page, space);
  const fold = page.getByRole("button", { name: "Fold Jobs before winter", exact: true });
  const unfold = page.getByRole("button", { name: "Unfold Jobs before winter", exact: true });
  await expect(fold).toBeHidden();

  await page.getByRole("textbox", { name: "Heading 1" }).first().hover();
  await expect(fold).toBeVisible();
  await expect(page.getByText("4 to do", { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "heading-fold-pointer");
  await fold.click();

  await expect
    .poll(() => listLines(page, space))
    .toEqual(["Jobs before winter", "Ideas", "Ask next door how deep their pond is."]);
  await page.mouse.move(0, 0);
  await expect(unfold).toBeVisible();
  await expect(page.getByText("4 to do", { exact: true })).toBeVisible();
  await lyingStill(page.getByRole("list", { name: space }));
  await saveScreenshot(page, testInfo, "heading-folded");

  await page.reload();
  await upToDate(page);
  await openSpace(page, space);
  await expect
    .poll(() => listLines(page, space))
    .toEqual(["Jobs before winter", "Ideas", "Ask next door how deep their pond is."]);
  await unfold.click();
  await expect.poll(() => listLines(page, space)).toEqual(written);
});

test("unfolds a folded heading to show a task typed under it, and reads all done once its tasks are ticked", async ({
  page,
}) => {
  await page.keyboard.type("## Spring planting");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Order bulbs");
  await page.keyboard.press("Escape");
  await saved(page);
  const heading = page.getByRole("textbox", { name: "Heading 2" });
  await heading.hover();
  await page.getByRole("button", { name: "Fold Spring planting", exact: true }).click();
  await expect.poll(() => listLines(page, space)).toEqual(["Spring planting"]);

  await heading.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Tomato cages");
  await page.keyboard.press("Escape");

  await expect
    .poll(() => listLines(page, space))
    .toEqual(["Spring planting", "[ ] Tomato cages", "[ ] Order bulbs"]);
  await heading.hover();
  await expect(page.getByText("2 to do", { exact: true })).toBeVisible();
  for (const task of ["Tomato cages", "Order bulbs"]) {
    await page.getByRole("checkbox", { name: `Done: ${task}`, exact: true }).click();
  }
  await heading.hover();
  await expect(page.getByText("all done", { exact: true })).toBeVisible();
});

test("folds a heading all done the day before once its list is opened again, never while it shows, and only once", async ({
  page,
}) => {
  const real = new Date();
  await page.clock.install({
    time: new Date(real.getFullYear(), real.getMonth(), real.getDate(), 23, 57),
  });
  await page.reload();
  await upToDate(page);
  await openSpace(page, space);
  await page.getByRole("list", { name: space }).getByRole("textbox").first().click();
  await page.keyboard.type("## Spring planting");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Order bulbs");
  await page.keyboard.press("Escape");
  await saved(page);
  await page.getByRole("checkbox", { name: "Done: Order bulbs", exact: true }).click();
  await saved(page);
  const written = await listLines(page, space);

  await page.clock.fastForward("04:00");
  await page.clock.runFor(2000);
  await openFoyerAgain(page);
  await upToDate(page);
  await expect.poll(() => listLines(page, space)).toEqual(written);

  await openToday(page);
  await openSpace(page, space);
  await expect.poll(() => listLines(page, space)).toEqual(["Spring planting"]);
  await expect(page.getByText("all done", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Unfold Spring planting", exact: true }).click();
  await expect.poll(() => listLines(page, space)).toEqual(written);

  await openToday(page);
  await openSpace(page, space);
  await expect.poll(() => listLines(page, space)).toEqual(written);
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

test("lists only a task's items under it, writes text under it in its document, and shows its open button while it holds more", async ({
  page,
}, testInfo) => {
  const bed = "Build the raised bed";
  const measure = "Measure the east bed";
  const planks = "Get the planks cut at the yard.";
  const openBed = page.getByRole("button", { name: `Open ${bed}`, exact: true });
  await page.keyboard.type(`[ ] ${bed}`);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.type(measure);
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");

  const under = page.getByRole("menu", { name: "Under a task", exact: true });
  await expect(under).toContainText("Text and headings go in its document");
  await expect(under.getByRole("menuitem")).toHaveCount(2);
  await expect(under.getByRole("menuitem", { name: "Task", exact: true })).toBeVisible();
  await expect(under).toContainText("⌘ Return");
  await saveScreenshot(page, testInfo, "space-list-under-a-task");
  await under.getByRole("menuitem", { name: /^Open the task to write/ }).click();

  await expect(itemLayer(page, bed)).toBeVisible();
  await expect(caretField(page)).toHaveValue("");
  await page.keyboard.type(planks);
  const lines = itemLayer(page, bed).getByRole("textbox");
  await expect.poll(() => lines.evaluateAll(valuesOf)).toEqual([measure, planks]);
  await saved(page);
  await closeItem(page, bed);

  await expect.poll(() => listLines(page, space)).toEqual([`[ ] ${bed}`, `[ ] ${measure}`]);
  await taskLine(page, measure).click();
  await page.keyboard.press("Escape");
  await page.mouse.move(1, (page.viewportSize()?.height ?? 2) - 1);
  await expect(openBed).toBeVisible();
  const openMeasure = page.getByRole("button", { name: `Open ${measure}`, exact: true });
  await expect(openMeasure).toHaveCount(0);
  await saved(page);
  await saveScreenshot(page, testInfo, "space-list-task-holding-text");
  if (!onPhone(page)) {
    await taskLine(page, measure).hover();
    await expect(openMeasure).toBeVisible();
    await page.mouse.move(1, (page.viewportSize()?.height ?? 2) - 1);
    await expect(openMeasure).toHaveCount(0);
  }

  await openBed.click();
  await expect(itemLayer(page, bed)).toBeVisible();
  await closeItem(page, bed);
  const today = await todayInBrowser(page);
  await openTaskDetails(page, bed);
  await pickTaskWhen(page, today);
  await page.getByRole("button", { name: "Save" }).click();
  await closeItem(page, bed);
  await saved(page);
  await openToday(page);
  await expect(taskRow(page, bed)).toBeVisible();
  await saveScreenshot(page, testInfo, "today-task-holding-text");
  await taskRow(page, bed).click();
  await expect(itemLayer(page, bed)).toBeVisible();
});

test("keeps the / menu under a line nested deep in the list whole on the screen", async ({
  page,
}) => {
  await page.keyboard.type("- Garden");
  for (const words of ["Beds", "Raised beds", "East bed", "Soil", "Compost"]) {
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.type(words);
  }
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.type("/");

  const heading = page.getByRole("menuitem", { name: "Heading 1", exact: true });
  await expect(heading).toContainText("#");
  await expect(heading).toBeInViewport({ ratio: 1 });
  const kinds = page.getByRole("menu").filter({ has: heading });
  await lyingStill(kinds);
  const caret = await boxOf(caretField(page));
  expect((await boxOf(kinds)).y).toBeGreaterThanOrEqual(caret.y + caret.height);
});

test("shows a top-level line's + and grip whole beside it to a mouse, with its menu whole on the screen", async ({
  page,
}, testInfo) => {
  await page.keyboard.type("Seeds to buy");
  await page.keyboard.press("Escape");
  const seeds = lineOf(page, "Text");
  const add = page.getByRole("button", { name: "Add a line below Seeds to buy", exact: true });
  const grip = page.getByRole("button", {
    name: "Move Seeds to buy, or open its menu",
    exact: true,
  });
  const menu = page.getByRole("menu", { name: "This line", exact: true });
  const shown = page.viewportSize();
  const windows = onPhone(page) || !shown ? [shown] : [shown, { width: 1440, height: 900 }];
  for (const window of windows) {
    if (window) await page.setViewportSize(window);
    await page.mouse.move(0, 0);
    await seeds.hover();
    await expect(add).toBeInViewport({ ratio: 1 });
    await expect(grip).toBeInViewport({ ratio: 1 });
    const [plus, held, line] = await Promise.all([boxOf(add), boxOf(grip), boxOf(seeds)]);
    expect(plus.x + plus.width).toBeLessThanOrEqual(held.x + 0.5);
    expect(held.x + held.width).toBeLessThanOrEqual(line.x + 0.5);
    await saveScreenshot(page, testInfo, `space-list-handle-${window?.width ?? "shown"}`);

    await grip.click();
    await lyingStill(menu);
    await expect(menu).toBeInViewport({ ratio: 1 });
    await grip.click();
    await expect(menu).toBeHidden();
  }

  await seeds.hover();
  await add.click();
  await expect(caretField(page)).toHaveValue("");
  expect((await boxOf(caretField(page))).y).toBeGreaterThan((await boxOf(seeds)).y);
});

test("opens the / menu over a line at the foot of a long list, clear of a touch keyboard and its strip", async ({
  page,
}, testInfo) => {
  for (let line = 1; line <= 30; line++) {
    await page.keyboard.type(`Line ${line}`);
    await page.keyboard.press("Enter");
  }
  await showTouchKeyboard(page, onPhone(page) ? 300 : 360);
  const strip = page.getByRole("toolbar", { name: "Typing" });
  await expect(strip).toBeVisible();
  const foot = (await boxOf(strip)).y;
  const title = await boxOf(page.getByRole("heading", { name: space, level: 1 }));
  await page.mouse.move(title.x + title.width / 2, title.y + title.height + 60);
  await expect
    .poll(async () => {
      const caret = await boxOf(caretField(page));
      const over = caret.y + caret.height + 8 - foot;
      if (over > 0) await page.mouse.wheel(0, over);
      return over;
    })
    .toBeLessThanOrEqual(0);
  await page.keyboard.type("/");

  const kinds = page.getByRole("menu", { name: "Turn into", exact: true });
  await lyingStill(kinds);
  await saveScreenshot(page, testInfo, "space-list-slash-menu-at-the-foot");
  const menu = await boxOf(kinds);
  const caret = await boxOf(caretField(page));
  const highlighted = await boxOf(kinds.getByRole("menuitem").first());
  expect(menu.y).toBeGreaterThanOrEqual(title.y + title.height);
  expect(highlighted.y + highlighted.height).toBeLessThanOrEqual(foot);
  if (menu.height <= caret.y - (title.y + title.height)) {
    expect(menu.y + menu.height).toBeLessThanOrEqual(caret.y);
  }
});

test("opens a task to write in it with ⌘Return from an empty line under it, leaving no line in the list", async ({
  page,
}) => {
  const fence = "Paint the fence";
  const coats = "Two coats, the green.";
  await page.keyboard.type(`[ ] ${fence}`);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("ControlOrMeta+Enter");

  await expect(itemLayer(page, fence)).toBeVisible();
  await expect(caretField(page)).toHaveValue("");
  await page.keyboard.type(coats);
  const lines = itemLayer(page, fence).getByRole("textbox");
  await expect.poll(() => lines.evaluateAll(valuesOf)).toEqual([coats]);
  await saved(page);
  await closeItem(page, fence);
  await expect.poll(() => listLines(page, space)).toEqual([`[ ] ${fence}`]);
});

test(
  "holds a / typed on a new task line, with no ring, until a kind is chosen or more is typed, leaving nothing once it's left",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const bins = "Take the bins out";
    const thread = "/r/gardening thread";
    const kinds = page.getByRole("menu", { name: "Turn into", exact: true });
    const under = page.getByRole("menu", { name: "Under a task", exact: true });
    const newLineAfter = async (title: string) => {
      await clickWords(taskLine(page, title));
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
    };
    await page.keyboard.type(`[ ] ${bins}`);
    await page.keyboard.press("Enter");

    await page.keyboard.type("/");
    await expect(kinds).toBeVisible();
    await expect(caretField(page)).toHaveValue("/");
    await expect(page.getByRole("checkbox", { name: "Done: /", exact: true })).toHaveCount(0);
    await saveScreenshot(page, testInfo, "space-list-slash-on-a-new-task");
    await page.keyboard.press("Tab");
    await expect(under).toBeVisible();
    await expect(caretField(page)).toHaveValue("/");
    await saved(page);

    await page.keyboard.press("Escape");
    await expect(under).toBeHidden();
    await expect(caretField(page)).toHaveValue("/");
    await page.keyboard.press("Escape");
    await expect.poll(() => listLines(page, space)).toEqual([`[ ] ${bins}`]);

    await newLineAfter(bins);
    await page.keyboard.type("/");
    await page.keyboard.press("Escape");
    await expect(kinds).toBeHidden();
    await page.keyboard.type(thread.slice(1));
    await expect(caretField(page)).toHaveValue(thread);
    await page.keyboard.press("Escape");

    await newLineAfter(thread);
    await page.keyboard.type("/he");
    await page.keyboard.press("Enter");
    await expect(kinds).toBeHidden();
    await expect(caretField(page)).toHaveValue("");
    await page.keyboard.type("Later");
    await page.keyboard.press("Escape");
    await saved(page);

    const written = [`[ ] ${bins}`, `[ ] ${thread}`, "Later"];
    await expect.poll(() => listLines(page, space)).toEqual(written);
    const other = await sameMemberOnAnotherDevice(page, space);
    await expectOnAnotherDevice.poll(() => listLines(other, space)).toEqual(written);
  },
);

test("offers only a task under a note in its list, its text going on the note's pages", async ({
  page,
}) => {
  const cake = await addTask(page, `Order the cake ${Date.now()}`);
  const ideas = `Party ideas ${Date.now()}`;
  await openNotebookOf(page, space);
  await newNote(page, ideas);
  await openSpace(page, space);
  await openTaskDetails(page, cake);
  await page.getByLabel("Put it under another item").fill(ideas);
  await page.getByRole("button", { name: `Put under “${ideas}”` }).click();
  await closeItem(page, cake);

  await clickWords(taskLine(page, cake));
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");

  const under = page.getByRole("menu", { name: "Under a note", exact: true });
  await expect(under).toContainText("Text and headings go on its pages");
  await expect(under.getByRole("menuitem")).toHaveCount(1);
  await expect(under.getByRole("menuitem", { name: "Task", exact: true })).toBeVisible();
});

function valuesOf(fields: Element[]) {
  return fields.map((field) => (field as HTMLTextAreaElement).value);
}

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

test("shows another device's change to the line the caret is in, the caret beside the same words", {
  tag: oneViewport,
}, async ({ page }) => {
  await lineOf(page, "Text").click();
  await page.keyboard.type("Seeds and bulbs");
  await page.keyboard.press("Escape");
  await saved(page);
  await expect.poll(() => listLines(page, space)).toEqual(["Seeds and bulbs"]);
  const task = await addTask(page, `Order compost ${Date.now()}`);
  const other = await sameMemberOnAnotherDevice(page, space);
  const mine = lineOf(page, "Task");

  await clickWords(mine);
  await expect.poll(() => caretOf(mine)).toBe(0);
  await openTaskDetails(other, task);
  const renamed = `${task} and mulch`;
  await other.getByLabel("Title").fill(renamed);
  await other.getByRole("button", { name: "Save" }).click();
  await closeItem(other, renamed);
  await saved(other);

  await expectOnAnotherDevice(mine).toHaveValue(renamed);
  await expect(mine).toBeFocused();
  expect(await caretOf(mine)).toBe(0);
  await page.keyboard.type("Now: ");
  await page.keyboard.press("Escape");
  await saved(page);
  await expectOnAnotherDevice(lineOf(other, "Task")).toHaveValue(`Now: ${renamed}`);

  const text = lineOf(page, "Text");
  await text.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" now");
  await saved(page);
  await expectOnAnotherDevice(lineOf(other, "Text")).toHaveValue("Seeds and bulbs now");
  await lineOf(other, "Text").click();
  await other.keyboard.press("End");
  for (const _ of " and bulbs now") await other.keyboard.press("Backspace");
  await other.keyboard.press("Escape");
  await saved(other);

  await expectOnAnotherDevice(text).toHaveValue("Seeds");
  await expect(text).toBeFocused();
  expect(await caretOf(text)).toBe("Seeds".length);
  await page.keyboard.type(" first");
  await page.keyboard.press("Escape");
  await saved(page);
  await expectOnAnotherDevice(lineOf(other, "Text")).toHaveValue("Seeds first");

  await text.click();
  await page.keyboard.press("End");
  for (const _ of "first") await page.keyboard.press("ArrowLeft");
  await expect.poll(() => caretOf(text)).toBe("Seeds ".length);
  await lineOf(other, "Text").click();
  await other.keyboard.press("Home");
  await other.keyboard.type("Buy ");
  await other.keyboard.press("Escape");
  await saved(other);

  await expectOnAnotherDevice(text).toHaveValue("Buy Seeds first");
  await expect(text).toBeFocused();
  expect(await caretOf(text)).toBe("Buy Seeds ".length);
  await page.keyboard.type("and bulbs ");
  await page.keyboard.press("Escape");
  await saved(page);
  await expectOnAnotherDevice(lineOf(other, "Text")).toHaveValue("Buy Seeds and bulbs first");
});

test("takes back what was typed with ⌘Z, leaving another device's change since as it is", {
  tag: oneViewport,
}, async ({ page }) => {
  await lineOf(page, "Text").click();
  await page.keyboard.type("Seeds");
  await page.keyboard.press("Escape");
  await saved(page);
  const task = await addTask(page, `Order compost ${Date.now()}`);
  const other = await sameMemberOnAnotherDevice(page, space);
  const mine = lineOf(page, "Task");
  const text = lineOf(page, "Text");

  await mine.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" now");
  await text.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" and bulbs");
  await expectOnAnotherDevice(lineOf(other, "Task")).toHaveValue(`${task} now`);
  await openTaskDetails(other, `${task} now`);
  const renamed = `${task} and mulch`;
  await other.getByLabel("Title").fill(renamed);
  await other.getByRole("button", { name: "Save" }).click();
  await closeItem(other, renamed);
  await saved(other);
  await expectOnAnotherDevice(mine).toHaveValue(renamed);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(text).toHaveValue("Seeds");
  await expect(text).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("Escape");
  await saved(page);
  await expect(mine).toHaveValue(renamed);
  await expect(text).toHaveValue("Seeds");
  await expectOnAnotherDevice(lineOf(other, "Text")).toHaveValue("Seeds");
  await expect(lineOf(other, "Task")).toHaveValue(renamed);
});

test("shows another device's change to the line of a task's document the caret is in", {
  tag: oneViewport,
}, async ({ page }) => {
  const task = await addTask(page, `Plant the beds ${Date.now()}`);
  await openFromList(page, task);
  await addUnderOpenTask(page, task, "Bark");
  await (await documentLine(page, task, "Bark")).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("Spread it thin");
  await page.keyboard.press("Escape");
  await saved(page);
  const other = await sameMemberOnAnotherDevice(page, space);
  await openFromList(other, task);

  const mine = await documentLine(page, task, "Bark");
  await mine.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" chips");
  await saved(page);
  for (const _ of "chips") await page.keyboard.press("ArrowLeft");
  await expect.poll(() => caretOf(mine)).toBe("Bark ".length);
  const theirs = await documentLine(other, task, "Bark chips");
  await theirs.click();
  await other.keyboard.press("Home");
  await other.keyboard.type("Pine ");
  await other.keyboard.press("Escape");
  await saved(other);

  await expectOnAnotherDevice(mine).toHaveValue("Pine Bark chips");
  await expect(mine).toBeFocused();
  expect(await caretOf(mine)).toBe("Pine Bark ".length);
  await page.keyboard.type("wood ");
  await page.keyboard.press("Escape");
  await saved(page);
  await expectOnAnotherDevice(theirs).toHaveValue("Pine Bark wood chips");

  const text = await documentLine(page, task, "Spread it thin");
  await expect(text).toHaveAccessibleName("Text");
  await text.click();
  await page.keyboard.press("End");
  const theirText = await documentLine(other, task, "Spread it thin");
  await theirText.click();
  await other.keyboard.press("End");
  await other.keyboard.type(" under the hedge");
  await other.keyboard.press("Escape");
  await saved(other);

  await expectOnAnotherDevice(text).toHaveValue("Spread it thin under the hedge");
  await expect(text).toBeFocused();
  expect(await caretOf(text)).toBe("Spread it thin".length);
  await page.keyboard.type(",");
  await page.keyboard.press("Escape");
  await saved(page);
  await expectOnAnotherDevice(theirText).toHaveValue("Spread it thin, under the hedge");
});

test("keeps what's typed in a line as it's saved, spaces at its end and all", {
  tag: oneViewport,
}, async ({ page }) => {
  const task = await addTask(page, `Order compost ${Date.now()}`);
  const mine = lineOf(page, "Task");
  await taskLine(page, task).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" today ");
  await saved(page);
  await expect(mine).toHaveValue(`${task} today `);

  await page.keyboard.type("please");
  await expect(mine).toHaveValue(`${task} today please`);
  await page.keyboard.press("Escape");
  await saved(page);
  await expect(mine).toHaveValue(`${task} today please`);
});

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

    const words = await boxOf(taskLine(page, "Party"));
    const from = { x: words.x + 1, y: words.y + words.height / 2 };
    await page.mouse.move(from.x, from.y);
    const handle = page.getByRole("button", { name: "Move Party, or open its menu" });
    await lyingStill(handle);
    const grip = await boxOf(handle);
    const at = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
    await page.mouse.move(at.x, at.y, { steps: Math.ceil((from.x - at.x) / 2) });
    await expect(handle).toBeVisible();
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

test(
  "lifts a task a mouse holds still and drops it where the lines part, while a mouse that moves at once selects its words",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    await page.keyboard.type("[ ] Party");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Bins out");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Cake");
    const typed = ["[ ] Party", "[ ] Bins out", "[ ] Cake"];
    await expect.poll(() => listLines(page, space)).toEqual(typed);
    await saved(page);
    const bins = taskLine(page, "Bins out");
    const words = await boxOf(bins);
    await page.mouse.move(words.x + 2, words.y + words.height / 2);
    await page.mouse.down();
    await page.mouse.move(words.x + 40, words.y + words.height / 2, { steps: 4 });
    await page.waitForTimeout(600);
    await page.mouse.up();
    expect(await bins.evaluate((field: HTMLTextAreaElement) => field.selectionEnd)).toBeGreaterThan(
      await bins.evaluate((field: HTMLTextAreaElement) => field.selectionStart),
    );
    await expect.poll(() => listLines(page, space)).toEqual(typed);

    const party = await boxOf(taskLine(page, "Party"));
    const cake = await boxOf(taskLine(page, "Cake"));
    const at = { x: party.x + party.width / 4, y: party.y + party.height / 2 };
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.move(at.x, cake.y + cake.height, { steps: 10 });
    await saveScreenshot(page, testInfo, "space-list-task-held");
    await page.mouse.up();

    const landed = ["[ ] Bins out", "[ ] Cake", "[ ] Party"];
    await expect.poll(() => listLines(page, space)).toEqual(landed);
    await saved(page);
    await page.reload();
    await upToDate(page);
    await openSpace(page, space);
    await expect.poll(() => listLines(page, space)).toEqual(landed);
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
  await page.getByLabel("Put it under another item").fill(ideas);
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
    await pickTaskWhen(page, today);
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
