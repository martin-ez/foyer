import { expect, type Locator, type Page } from "@playwright/test";
import {
  captureButton,
  captureField,
  captureSheet,
  closeCapture,
  openCapture,
} from "../web-checks/capture";
import { allCardsHeading, card, fingerOn, onPhone } from "../web-checks/moving";
import { expectOnFreshPage, freshPage, openNotebookOf, putNotebookBack } from "../web-checks/notes";
import {
  addUnderOpenTask,
  boxOf,
  clickWords,
  closeItem,
  documentLine,
  itemGone,
  itemLayer,
  openFromList,
  spaceMenu,
  taskLine,
} from "../web-checks/tasks";
import { sizeOf, test, untilStill } from "./measure";
import {
  inView,
  openHousehold,
  restingBoxOf,
  restingMiddleOf,
  showCards,
  slide,
  spaces,
  tap,
} from "./motion";

const task = spaces.House[0];
const parent = spaces.House[7];

test.beforeEach(async ({ page }) => {
  await openHousehold(page);
  await inView(page, "House");
});

test("opens a task from its line", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("opens a task from its line", {
    prepare: async () => {
      if (await itemLayer(page, task).isVisible()) await closeItem(page, task);
      await clickWords(taskLine(page, task));
      const open = page.getByRole("button", { name: `Open ${task}`, exact: true });
      at = await restingMiddleOf(page, open);
    },
    act: () => tap(page, at),
    arrived: () => expect(itemLayer(page, task)).toBeVisible(),
  });
});

test("closes a task back to its list", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("closes a task back to its list", {
    prepare: async () => {
      await openFromList(page, task);
      const close = page.getByRole("button", { name: `Close ${task}`, exact: true });
      at = await restingMiddleOf(page, close);
    },
    act: () => tap(page, at),
    arrived: () => itemGone(page, task),
  });
});

test("opens the capture", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("opens the capture", {
    budget: { ipad: 80 },
    prepare: async () => {
      if (await captureSheet(page).isVisible()) await closeCapture(page);
      at = await restingMiddleOf(page, captureButton(page, false));
    },
    act: () => tap(page, at),
    arrived: () => expect(captureSheet(page)).toBeVisible(),
  });
});

test("closes the capture by pulling it down, on a phone", async ({ page, measure }) => {
  test.skip(!onPhone(page), "Only a phone's sheets are pulled down.");
  let from = { x: 0, y: 0 };
  let to = { x: 0, y: 0 };
  await measure("pulls the capture down to close it", {
    prepare: async () => {
      if (!(await captureSheet(page).isVisible())) await openCapture(page);
      const sheet = await restingBoxOf(page, captureSheet(page));
      from = { x: sheet.x + sheet.width / 2, y: sheet.y + 4 };
      to = { x: from.x, y: from.y + sheet.height * 0.6 };
    },
    act: async () => slide(page, await fingerOn(page), from, to),
    arrived: () => expect(captureSheet(page)).toBeHidden(),
  });
});

test("adds a task with the capture, which lands in its list", async ({ page, measure }) => {
  let title = "";
  let added = 0;
  await measure("adds a task with the capture", {
    budget: { phone: 55 },
    prepare: async () => {
      if (!(await captureSheet(page).isVisible())) await openCapture(page);
      added += 1;
      title = `Fold the laundry ${added}`;
      await captureField(page).fill(title);
    },
    act: () => captureField(page).press("Enter"),
    arrived: () =>
      expect(captureSheet(page).getByRole("status")).toContainText(`“${title}” is in House`),
  });
  await closeCapture(page);
});

test("puts the caret in a new task at the foot of a list", async ({ page, measure }) => {
  const foot = page
    .getByRole("list", { name: "Groceries" })
    .getByRole("button", { name: "New task", exact: true });
  const caret = page.getByRole("textbox").and(page.locator(":focus"));
  let at = { x: 0, y: 0 };
  await inView(page, "Groceries");
  await measure("puts the caret in a new task at the foot of a list", {
    prepare: async () => {
      if ((await caret.count()) > 0) await page.keyboard.press("Escape");
      await foot.scrollIntoViewIfNeeded();
      at = await restingMiddleOf(page, foot);
    },
    act: () => tap(page, at),
    arrived: () => expect(caret).toHaveValue(""),
  });
});

test("lifts the / menu over a new task in a list, fading its ring", async ({ page, measure }) => {
  const foot = page
    .getByRole("list", { name: "Groceries" })
    .getByRole("button", { name: "New task", exact: true });
  const caret = page.getByRole("textbox").and(page.locator(":focus"));
  const menu = page.getByRole("menu", { name: "Turn into", exact: true });
  await inView(page, "Groceries");
  await measure("lifts the / menu over a new task", {
    prepare: async () => {
      if (await menu.isVisible()) await page.keyboard.press("Backspace");
      await expect(menu).toBeHidden();
      if ((await caret.count()) === 0) {
        await foot.scrollIntoViewIfNeeded();
        await tap(page, await restingMiddleOf(page, foot));
      }
      await expect(caret).toHaveValue("");
      await untilStill(page);
    },
    act: () => page.keyboard.type("/"),
    arrived: () => expect(menu).toBeVisible(),
  });
});

test("ticks a task in its list", async ({ page, measure }) => {
  const groceries = [...spaces.Groceries];
  let title = "";
  let at = { x: 0, y: 0 };
  await inView(page, "Groceries");
  await measure("ticks a task", {
    budget: { phone: 60 },
    prepare: async () => {
      title = groceries.shift() ?? "";
      at = await restingMiddleOf(page, page.getByRole("checkbox", { name: `Done: ${title}` }));
    },
    act: () => tap(page, at),
    arrived: () =>
      expect(page.getByRole("checkbox", { name: `Done: ${title}`, checked: false })).toHaveCount(0),
  });
});

test("folds a list's done tasks away as it hides them, and lays them back with Show", async ({
  page,
  measure,
}) => {
  const done = spaces.Groceries.slice(-2);
  const first = done[0] ?? "";
  const shown = page.getByRole("switch", { name: "Show done tasks" });
  const show = page.getByRole("button", { name: /^Show the (\d+ )?done tasks?$/ });
  await inView(page, "Groceries");
  for (const title of done) {
    const tick = page.getByRole("checkbox", { name: `Done: ${title}`, exact: true });
    if (!(await tick.isChecked())) await tick.click();
  }
  let at = { x: 0, y: 0 };
  await measure("folds a list's done tasks away", {
    prepare: async () => {
      if (!(await shown.isVisible())) await spaceMenu(page).click();
      if (!(await shown.isChecked())) await shown.click();
      await expect(taskLine(page, first)).toBeVisible();
      at = await restingMiddleOf(page, shown);
    },
    act: () => tap(page, at),
    arrived: () => expect(taskLine(page, first)).toBeHidden(),
  });
  await spaceMenu(page).click();
  await measure("lays a list's done tasks back with Show", {
    prepare: async () => {
      if (!(await show.isVisible())) {
        await inView(page, "House");
        await inView(page, "Groceries");
      }
      await show.scrollIntoViewIfNeeded();
      at = await restingMiddleOf(page, show);
    },
    act: () => tap(page, at),
    arrived: () => expect(taskLine(page, first)).toBeVisible(),
  });
  await spaceMenu(page).click();
  await shown.click();
  await expect(shown).toBeChecked();
  await spaceMenu(page).click();
});

const pantry = { heading: "Pantry", tasks: ["Flour", "Lentils", "Olive oil", "Tinned tomatoes"] };

async function pantryUnderAHeading(page: Page) {
  await inView(page, "Groceries");
  const heading = page.getByRole("textbox", { name: "Heading 2" });
  if ((await heading.count()) > 0) return heading;
  await page
    .getByRole("list", { name: "Groceries" })
    .getByRole("button", { name: "New task", exact: true })
    .click();
  await page.keyboard.press("Backspace");
  await page.keyboard.type(`## ${pantry.heading}`);
  for (const task of pantry.tasks) {
    await page.keyboard.press("Enter");
    await page.keyboard.type(task);
  }
  await page.keyboard.press("Escape");
  await untilStill(page);
  return heading;
}

function foldOf(page: Page, way: "Fold" | "Unfold"): Locator {
  return page.getByRole("button", { name: `${way} ${pantry.heading}`, exact: true });
}

async function foldedIs(page: Page, folded: boolean) {
  const heading = await pantryUnderAHeading(page);
  if ((await foldOf(page, "Unfold").isVisible()) === folded) return heading;
  await heading.click();
  await foldOf(page, folded ? "Fold" : "Unfold").click();
  await expect(taskLine(page, pantry.tasks[0] ?? "")).toBeVisible({ visible: !folded });
  await page.keyboard.press("Escape");
  return heading;
}

test("folds a heading's section away under it", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("folds a heading's section", {
    prepare: async () => {
      const heading = await foldedIs(page, false);
      await heading.click();
      at = await restingMiddleOf(page, foldOf(page, "Fold"));
    },
    act: () => tap(page, at),
    arrived: () => expect(taskLine(page, pantry.tasks[0] ?? "")).toBeHidden(),
  });
});

test("unfolds a heading's section from under it", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("unfolds a heading's section", {
    prepare: async () => {
      await foldedIs(page, true);
      at = await restingMiddleOf(page, foldOf(page, "Unfold"));
    },
    act: () => tap(page, at),
    arrived: () => expect(taskLine(page, pantry.tasks.at(-1) ?? "")).toBeVisible(),
  });
});

function notesSection(page: Page, way: "Fold" | "Unfold"): Locator {
  return page.getByRole("button", { name: new RegExp(`^${way} Notes, \\d+$`) });
}

async function notesSectionOpen(page: Page, open: boolean) {
  const head = notesSection(page, "Fold").or(notesSection(page, "Unfold"));
  if ((await head.count()) === 0) {
    await openNotebookOf(page, "House");
    await page.getByRole("button", { name: "New note" }).click();
    await expectOnFreshPage(page);
    const paper = await restingBoxOf(page, freshPage(page));
    await page.mouse.click(paper.x + paper.width / 2, paper.y + paper.height * 0.3);
    await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
    await page.keyboard.type("Paint colours for the hall");
    await page.keyboard.press("Escape");
    await putNotebookBack(page);
    await expect(head).toBeVisible();
  }
  await head.scrollIntoViewIfNeeded();
  if (await notesSection(page, open ? "Unfold" : "Fold").isVisible()) {
    await head.click();
  }
  await expect(notesSection(page, open ? "Fold" : "Unfold")).toBeVisible();
  await untilStill(page);
}

function noteRows(page: Page): Locator {
  return page.getByRole("button", { name: /^Note[:,] / });
}

test("unfolds a space's Notes section from under its head", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("unfolds a space's Notes section", {
    prepare: async () => {
      await notesSectionOpen(page, false);
      at = await restingMiddleOf(page, notesSection(page, "Unfold"));
    },
    act: () => tap(page, at),
    arrived: () => expect(noteRows(page).first()).toBeVisible(),
  });
});

test("folds a space's Notes section away under its head", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("folds a space's Notes section", {
    prepare: async () => {
      await notesSectionOpen(page, true);
      at = await restingMiddleOf(page, notesSection(page, "Fold"));
    },
    act: () => tap(page, at),
    arrived: () => expect(noteRows(page)).toHaveCount(0),
  });
});

test("opens a task under another, on top of its document", async ({ page, measure }) => {
  const under = "Buy plant food";
  await openFromList(page, parent);
  await addUnderOpenTask(page, parent, under);
  await measure("opens a task on top of its parent's document", {
    prepare: async () => {
      if (await itemLayer(page, under).isVisible()) await closeItem(page, under);
      await clickWords(await documentLine(page, parent, under));
    },
    act: () => page.keyboard.press("ControlOrMeta+Enter"),
    arrived: () => expect(itemLayer(page, under)).toBeVisible(),
  });
  await closeItem(page, under);
  await closeItem(page, parent);
});

test("goes back from a task to the one it's under", async ({ page, measure }) => {
  const under = "Buy a watering can";
  let at = { x: 0, y: 0 };
  await openFromList(page, parent);
  await addUnderOpenTask(page, parent, under);
  await measure("goes back to the task it's under", {
    prepare: async () => {
      if (!(await itemLayer(page, under).isVisible())) {
        await clickWords(await documentLine(page, parent, under));
        await page.keyboard.press("ControlOrMeta+Enter");
      }
      const back = itemLayer(page, under).getByRole("button", { name: `Under ${parent}` });
      at = await restingMiddleOf(page, back);
    },
    act: () => tap(page, at),
    arrived: () => itemGone(page, under),
  });
  await closeItem(page, parent);
});

test("indents a task under the one above, its thread drawing down to it", async ({
  page,
  measure,
}) => {
  const line = taskLine(page, spaces.House[1]);
  const leftOf = async () => (await boxOf(line)).x;
  const outdented = async () => {
    await line.click();
    const outer = await leftOf();
    const above = (await boxOf(taskLine(page, spaces.House[0]))).x;
    if (outer > above + 1) await page.keyboard.press("Shift+Tab");
    await untilStill(page);
    return Math.min(outer, above);
  };
  let outer = 0;
  await measure("indents a task under the one above", {
    prepare: async () => {
      outer = await outdented();
    },
    act: () => page.keyboard.press("Tab"),
    arrived: () => expect.poll(leftOf).toBeGreaterThan(outer + 1),
  });
  await outdented();
  await page.keyboard.press("Escape");
});

test("scrolls a long list by itself under a task held at its foot, above the spaces' tray", async ({
  page,
  measure,
}) => {
  const space = "Moving house";
  const boxes = Array.from({ length: 30 }, (_, n) => `Pack box ${n + 1}`);
  await showCards(page);
  await page.getByRole("button", { name: "New space" }).click();
  await page.getByLabel("Space name").fill(space);
  await page.getByRole("button", { name: "Create personal" }).click();
  await expect(card(page, space)).toBeAttached();
  await untilStill(page);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(allCardsHeading(page)).toBeHidden();
  await inView(page, space);
  await page.getByRole("list", { name: space }).getByRole("textbox").first().click();
  await page.keyboard.type(`[ ] ${boxes[0]}`);
  for (const title of boxes.slice(1)) {
    await page.keyboard.press("Enter");
    await page.keyboard.type(title);
  }
  const titles = () =>
    page
      .getByRole("list", { name: space })
      .getByRole("textbox", { name: "Task", exact: true })
      .evaluateAll((fields) => fields.map((field) => (field as HTMLTextAreaElement).value));
  await expect.poll(titles, { timeout: 30_000 }).toHaveLength(boxes.length);
  await page.keyboard.press("Escape");
  const tray = page.getByRole("group", { name: "Move to a space" });
  let finger: Awaited<ReturnType<typeof fingerOn>> | null = null;
  let held = { x: 0, y: 0 };
  let trayTop = 0;
  let last = "";
  const letGo = async () => {
    await finger?.up();
    finger = null;
    await expect(tray).toBeHidden();
  };
  await measure("scrolls a long list under a task held at its foot", {
    prepare: async () => {
      await letGo();
      const { height } = await sizeOf(page);
      const list = await boxOf(page.getByRole("list", { name: space }));
      await page.mouse.move(list.x + list.width / 2, height / 2);
      await page.mouse.wheel(0, -30_000);
      const order = await titles();
      last = order.at(-1) ?? "";
      const from = await restingMiddleOf(page, taskLine(page, order[0] ?? ""));
      finger = await fingerOn(page);
      await finger.down(from);
      await page.waitForTimeout(700);
      held = { x: from.x, y: height / 2 };
      for (let step = 1; step <= 12; step++) {
        await finger.move({ x: from.x, y: from.y + ((held.y - from.y) * step) / 12 });
      }
      trayTop = (await restingBoxOf(page, tray)).y;
    },
    act: async () => {
      for (let step = 1; step <= 6; step++) {
        await page.waitForTimeout(16);
        await finger?.move({ x: held.x, y: held.y + ((trayTop - 12 - held.y) * step) / 6 });
      }
    },
    arrived: () =>
      expect
        .poll(async () => {
          const line = await boxOf(taskLine(page, last));
          return line.y + line.height;
        })
        .toBeLessThan(trayTop),
  });
  await letGo();
  await spaceMenu(page).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByRole("button", { name: "Restore" })).toBeVisible();
});
