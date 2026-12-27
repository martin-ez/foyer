import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  closeMenuOf,
  fingerOn,
  goTo,
  hasColumns,
  menuOf,
  openAddressOf,
  openApp,
  openMenu,
  pageOf,
  reopenWithTextOf,
  rowOf,
  titleOf,
  turnInto,
  untilNothingMoves,
} from "./app";
import { oneViewport, onlyPhone, onlyWide } from "./browser";
import { saveScreenshot } from "./screenshot";
import { housemate, signIn } from "./sign-in";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  await openApp(page);
});

test("the Inbox is sorted a line at a time, by tapping a space or what else can be done", async ({
  page,
}, testInfo) => {
  await goTo(page, "Inbox");
  await page.getByRole("button", { name: /^Sort all/ }).click();
  const bar = page.getByRole("toolbar", { name: "Sort this line" });
  await expect(bar).toBeVisible();
  const left = async () => {
    const [says] = await bar.getByText(/^\d+ left$/).allTextContents();
    return Number.parseInt(says ?? "", 10);
  };
  const before = await left();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "sorting");

  await bar.getByRole("button", { name: "Move to Garden" }).click();
  await expect(page.getByText(/is in Garden/)).toBeVisible();
  expect(await left()).toBe(before - 1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(left).toBe(before);

  await page.keyboard.press("Escape");
  await expect(bar).toBeHidden();
  await expect(titleOf(page, "Inbox")).toBeVisible();
});

test(
  "the line being sorted stays over a message, and where it is once the message goes",
  {
    tag: onlyPhone,
  },
  async ({ page }, testInfo) => {
    const bar = await startSorting(page);
    const message = messageOn(page);
    const lit = rowOf(page, "Print the train tickets");
    for (const skipped of ["Swimming", "Return", "Ask", "Lamp"]) {
      await bar.getByRole("button", { name: "Skip" }).click();
      await expect(
        page.getByText(new RegExp(`^“${skipped}.* stays in your Inbox$`)),
      ).toBeAttached();
      await expect(message).toHaveText("");
    }
    await bar.getByRole("button", { name: "Delete" }).click();
    await expect(message).toContainText(/“Marta’s.* is deleted/);
    await expect.poll(() => coveredBy(message, lit), { intervals: [100] }).toBeLessThanOrEqual(0);
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "message-over-sorting");

    const before = await lit.boundingBox();
    await expect(message).toHaveText("", { timeout: 8000 });
    await untilNothingMoves(page);
    expect(await lit.boundingBox()).toEqual(before);
  },
);

test("the line being sorted stays over a message that comes while it's lit", {
  tag: onlyPhone,
}, async ({ page }) => {
  await startSorting(page);
  const lit = rowOf(page, "Print the train tickets");
  await lit.click();
  await untilNothingMoves(page);
  await bringRefusal(page);
  const message = messageOn(page);
  await expect.poll(() => coveredBy(message, lit), { intervals: [100] }).toBeLessThanOrEqual(0);
});

test("a message leaves the page where it is for someone who scrolled away from the line they sort", {
  tag: onlyPhone,
}, async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 480 });
  await startSorting(page);
  await rowOf(page, "Print the train tickets").click();
  await untilNothingMoves(page);
  const first = rowOf(page, "Swimming lessons for spring");
  await expect(first).not.toBeInViewport();
  await page.mouse.move(200, 120);
  await page.mouse.wheel(0, -900);
  await expect(first).toBeInViewport();
  await untilNothingMoves(page);
  const before = await first.boundingBox();

  await bringRefusal(page);
  await untilNothingMoves(page);
  expect(await first.boundingBox()).toEqual(before);
});

test(
  "a new space is named, shared and archived, which the other person sees at once",
  {
    tag: oneViewport,
  },
  async ({ page, browser }, testInfo) => {
    const context = await browser.newContext(testInfo.project.use);
    const other = await context.newPage();
    await signIn(other, housemate);
    await expect(titleOf(other, "Today")).toBeVisible();

    await openMenu(page);
    await menuOf(page).getByRole("button", { name: "New space" }).click();
    const title = page.getByRole("textbox", { name: "Name of this space" });
    await expect(title).toBeFocused();
    await expect(moreFor(page, "space")).toBeHidden();
    await page.keyboard.type("Allotment");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Seeds to order");
    await moreFor(page, "space").click();
    await page.getByRole("button", { name: "Who sees it: Only you" }).click();
    await page.getByRole("radio", { name: /^Everyone/ }).click();
    await expect(page.getByRole("alertdialog")).toContainText(
      "After that, it can’t be made private",
    );
    await page.getByRole("button", { name: "Keep it private" }).click();
    await expect(page.getByRole("radio", { name: /^Only you/ })).toBeChecked();
    await page.getByRole("radio", { name: /^Everyone/ }).click();
    await page.getByRole("button", { name: "Share it" }).click();
    await expect(page.getByRole("radio", { name: /^Only you/ })).toBeDisabled();
    await page.getByRole("radio", { name: /^Everyone/ }).press("ArrowUp");
    await expect(page.getByRole("radio", { name: /^Everyone/ })).toBeFocused();
    await expect(page.getByText("Once shared, a space stays shared.")).toBeVisible();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByRole("button", { name: "Who sees it: Shared" })).toBeVisible();
    await page.keyboard.press("Escape");

    await goTo(other, "Allotment");
    await expect(other.getByText("Seeds to order").first()).toBeVisible();
    await moreFor(page, "space").click();
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(other.getByRole("status")).toContainText("“Allotment” was archived");
    await expect(titleOf(other, "Today")).toBeVisible();
    await openAddressOf(other, "Allotment");
    await expect(titleOf(other, "Allotment")).toBeVisible();
    await expect(moreFor(other, "space")).toBeHidden();

    await openMenu(other);
    await menuOf(other).getByRole("button", { name: "Archived" }).click();
    await menuOf(other).getByRole("button", { name: "Bring back Allotment" }).click();
    await openMenu(page);
    await expect(menuOf(page).getByRole("button", { name: "Allotment" })).toBeVisible();
    await context.close();
  },
);

test("the menu has the Budget and Habits with the places, and private spaces apart from the shared ones", async ({
  page,
}) => {
  const shared = ["Home", "Christmas", "Garden"];
  if (hasColumns(page)) {
    const groupOf = (name: string) => menuOf(page).getByRole("group", { name }).getByRole("button");
    await expect(groupOf("Shared spaces")).toHaveCount(shared.length);
    await expect(groupOf("Private spaces")).toHaveAccessibleName("Kyoto trip");
  }

  await openMenu(page);

  const rows = menuOf(page).getByRole("button").or(menuOf(page).getByRole("heading"));
  const names = (await rows.allInnerTexts()).map((row) => row.split("\n")[0]);
  expect(names).toEqual([
    ...["Search", "Today", "Calendar", "Inbox", "Budget", "Habits"],
    ...["Shared spaces", ...shared],
    ...["Private spaces", "Kyoto trip", "New space"],
    "Settings",
  ]);
  await menuOf(page).getByRole("button", { name: "Budget" }).click();
  await expect(titleOf(page, "Budget")).toBeVisible();
});

test("a space dragged in the menu keeps its new place, and a tap still opens one", async ({
  page,
}, testInfo) => {
  await openMenu(page);
  await untilNothingMoves(page);
  const before = await sharedSpacesInMenu(page);
  const [first, last] = [before[0] ?? "", before.at(-1) ?? ""];
  const boxOf = async (name: string) => {
    const box = await menuOf(page).getByRole("button", { name }).boundingBox();
    return { x: (box?.x ?? 0) + 60, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 };
  };
  const finger = await fingerOn(page);
  const [from, to] = [await boxOf(last), await boxOf(first)];
  await finger.down(from.x, from.y);
  await finger.moveTo(from.x, from.y - 4);
  const followsFinger = async () => (await boxOf(last)).y < from.y;
  await expect.poll(followsFinger, { intervals: [100] }).toBe(true);
  await finger.slideTo(to.x, to.y);
  await saveScreenshot(page, testInfo, "ordering-spaces");
  await finger.up();
  const after = [last, ...before.slice(0, -1)];
  await expect.poll(() => sharedSpacesInMenu(page)).toEqual(after);
  await expect(titleOf(page, "Today")).toBeAttached();

  await menuOf(page).getByRole("button", { name: last }).focus();
  await page.keyboard.press("Alt+ArrowDown");
  const between = [before[0] ?? "", last, ...before.slice(1, -1)];
  await expect.poll(() => sharedSpacesInMenu(page)).toEqual(between);
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => sharedSpacesInMenu(page)).toEqual(after);

  await page.reload();
  await openMenu(page);
  await expect.poll(() => sharedSpacesInMenu(page)).toEqual(after);
  await menuOf(page).getByRole("button", { name: first }).click();
  await expect(titleOf(page, first)).toBeVisible();
  await goTo(page, "Garden");
  await expect(rowOf(page, "Order seeds for spring")).toBeVisible();
});

test(
  "in the largest text on a phone, the bar for sorting stays within the screen, and its month scrolls",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await goTo(page, "Inbox");
    await reopenWithTextOf(page, 32, "Inbox");
    const bar = await startSorting(page);
    await bar.getByRole("button", { name: "Date", exact: true }).click();
    const lastDays = bar.locator('[role="grid"]:not([inert] *) [role="row"]').last();
    await expect(lastDays).toBeAttached();
    await untilNothingMoves(page);
    for (const name of ["Done", "Today", "No date", "Skip"]) {
      await expect(bar.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
    await expect(lastDays).not.toBeInViewport();
    const finger = await fingerOn(page);
    await finger.down(200, 400);
    await finger.slideTo(200, 100);
    await finger.up();
    await expect(lastDays).toBeInViewport({ ratio: 1 });
    await expect(bar.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
    await saveScreenshot(page, testInfo, "largest-text-sorting-month");
  },
);

async function startSorting(page: Page): Promise<Locator> {
  await goTo(page, "Inbox");
  await page.getByRole("button", { name: /^Sort all/ }).click();
  const bar = page.getByRole("toolbar", { name: "Sort this line" });
  await expect(bar).toBeVisible();
  await untilNothingMoves(page);
  return bar;
}

function messageOn(page: Page): Locator {
  return page.getByRole("status").last();
}

async function coveredBy(message: Locator, row: Locator): Promise<number> {
  const [over, under] = [await message.boundingBox(), await row.boundingBox()];
  return (under?.y ?? 0) + (under?.height ?? 0) - (over?.y ?? 0);
}

async function bringRefusal(page: Page) {
  await page.evaluate((inbox) => {
    const { sync } = globalThis.foyerDocuments ?? {};
    const items = [...(sync?.state.rows.item.values() ?? [])];
    const spaceId = items.find(({ space }) => space?.kind === inbox)?.id ?? "";
    sync?.make({ case: "spaceSetShowDone", value: { spaceId, showDone: false } } as never);
  }, SpaceKind.INBOX);
  await expect(messageOn(page)).toContainText("can’t change");
}

async function hideDoneTasksOfHome(page: Page) {
  await goTo(page, "Home");
  await page.getByRole("button", { name: "Tick Take back the library books" }).click();
  await expect(
    page.getByRole("button", { name: "Untick Take back the library books" }),
  ).toBeVisible();
  await moreFor(page, "space").click();
  await page.getByRole("button", { name: "Hide done tasks" }).click();
}

async function sharedSpacesInMenu(page: Page): Promise<string[]> {
  const names = ["Home", "Christmas", "Garden"];
  const rows = await menuOf(page).getByRole("button").allInnerTexts();
  return rows.map((row) => row.split("\n")[0] ?? "").filter((name) => names.includes(name));
}

test("a space hides its done tasks from its menu, and shows them again", async ({ page }) => {
  const done = page.getByRole("button", { name: "Untick Take back the library books" });
  await hideDoneTasksOfHome(page);
  await expect(done).toBeHidden();
  await expect(page.getByRole("button", { name: "Tick Take the bins out" })).toBeVisible();

  await moreFor(page, "space").click();
  await page.getByRole("button", { name: "Show done tasks" }).click();
  await expect(done).toBeVisible();
  await expect(page.getByRole("button", { name: /^\d+ done/ })).toBeHidden();
});

test("someone looks at the done tasks a space hides, until they leave its page", async ({
  page,
}, testInfo) => {
  const done = page.getByRole("button", { name: "Untick Take back the library books" });
  const line = page.getByRole("button", { name: /^\d+ done/ });
  await hideDoneTasksOfHome(page);
  await expect(line).toHaveAccessibleName(/^\d+ done, hidden · Show$/);
  await line.scrollIntoViewIfNeeded();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "done-hidden");

  await line.click();
  await expect(done).toBeVisible();
  await expect(line).toHaveAccessibleName(/^\d+ done · Hide$/);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "done-looked-at");
  await line.click();
  await expect(done).toBeHidden();

  await line.click();
  await rowOf(page, "Take back the library books").tap();
  await expect(titleOf(page, "Take back the library books")).toBeVisible();
  await page.goBack();
  await expect(titleOf(page, "Take back the library books")).toBeHidden();
  await expect(done).toBeVisible();

  await goTo(page, "Garden");
  await goTo(page, "Home");
  await expect(line).toHaveAccessibleName(/hidden · Show$/);
  await expect(done).toBeHidden();
});

test("a space whose tasks are all done and hidden says so", { tag: oneViewport }, async ({
  page,
}) => {
  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "New space" }).click();
  await expect(page.getByRole("textbox", { name: "Name of this space" })).toBeFocused();
  await page.keyboard.type("Allotment");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Seeds to order");
  await turnInto(page, "Task");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Tick Seeds to order" }).click();
  await moreFor(page, "space").click();
  await page.getByRole("button", { name: "Hide done tasks" }).click();
  await expect(page.getByText("All done", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "1 done, hidden · Show" }).click();
  await expect(page.getByRole("button", { name: "Untick Seeds to order" })).toBeVisible();
  await expect(page.getByText("All done", { exact: true })).toBeHidden();
});

test("a space gets another colour from its menu, which Ctrl Z takes back", async ({
  page,
}, testInfo) => {
  await goTo(page, "Garden");
  const colourNow = page.getByRole("button", { name: /^Colour:/ });
  await moreFor(page, "space").click();
  await expect(colourNow).toHaveAccessibleName("Colour: Sage");
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "space-menu");

  await colourNow.click();
  await expect(page.getByRole("radio", { name: "Sage" })).toBeChecked();
  await page.getByRole("radio", { name: "Moss" }).click();
  await expect(page.getByRole("radio", { name: "Moss" })).toBeChecked();
  await page.getByRole("radio", { name: "Plum" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("radio", { name: "Plum" })).toBeChecked();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(colourNow).toHaveAccessibleName("Colour: Plum");
  await page.keyboard.press("Escape");
  await expect(colourNow).toBeHidden();

  await page.keyboard.press("Control+z");
  await moreFor(page, "space").click();
  await expect(colourNow).toHaveAccessibleName("Colour: Moss");
});

test("a space gets an icon from its menu, which takes the place of its tab, and goes back to none", async ({
  page,
}, testInfo) => {
  await pickIcons(page);
  await page.getByRole("button", { name: "Icon", exact: true }).click();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "space-icons");
});

test("a space gets an icon from its menu on a computer's screen too", {
  tag: onlyWide,
}, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole("button", { name: "Open the menu" })).toBeHidden();
  await pickIcons(page);
});

test("the arrow keys and Space alone pick a space's icon, and Tab stops at the icons once", {
  tag: oneViewport,
}, async ({ page }) => {
  await goTo(page, "Garden");
  await moreFor(page, "space").click();
  await page.getByRole("button", { name: "Icon", exact: true }).click();
  const find = page.getByRole("textbox", { name: "Find an icon" });
  const focused = page.getByRole("radio").and(page.locator(":focus"));
  const middle = async () => {
    const { x = 0, y = 0, width = 0 } = (await focused.boundingBox()) ?? {};
    return { x: x + width / 2, y };
  };
  await find.focus();
  await page.keyboard.press("Tab");
  await expect(focused).toHaveAccessibleName("Flower");
  await expect(focused).toBeChecked();

  const flower = await middle();
  await page.keyboard.press("ArrowDown");
  await expect(focused).not.toHaveAccessibleName("Flower");
  const below = await middle();
  expect(below.x).toBeCloseTo(flower.x, 0);
  expect(below.y).toBeGreaterThan(flower.y);
  await page.keyboard.press("ArrowRight");
  expect((await middle()).x).toBeGreaterThan(below.x);
  await expect(focused).not.toBeChecked();
  await page.keyboard.press("Shift+Tab");
  await expect(find).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(focused).toHaveAccessibleName("Flower");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(focused).toBeChecked();
  await expect(focused).not.toHaveAccessibleName("Flower");

  await find.fill("camp");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("radio").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(focused).toBeChecked();
});

async function pickIcons(page: Page) {
  const icon = (name: string) => page.getByRole("radio", { name, exact: true }).first();
  const openIcons = async () => {
    await moreFor(page, "space").click();
    await page.getByRole("button", { name: "Icon", exact: true }).click();
  };
  const inMenu = async () => {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("group", { name: "This space" })).toBeHidden();
    await openMenu(page);
    await untilNothingMoves(page);
    const drawn = await menuOf(page).getByRole("button", { name: "Garden" }).screenshot();
    if (await closeMenuOf(page).isVisible()) await closeMenuOf(page).click();
    await untilNothingMoves(page);
    return drawn.toString("base64");
  };
  await goTo(page, "Garden");
  await openIcons();
  await expect(icon("Flower")).toBeChecked();
  const flower = await inMenu();

  await openIcons();
  const find = page.getByRole("textbox", { name: "Find an icon" });
  await find.fill("camp");
  await icon("Tent").click();
  await expect(icon("Tent")).toBeChecked();
  await find.fill("");
  await icon("Star").focus();
  await page.keyboard.press("Space");
  await expect(icon("Star")).toBeChecked();
  const star = await inMenu();

  await openIcons();
  await icon("No icon, only its colour").click();
  await expect(icon("No icon, only its colour")).toBeChecked();
  const tab = await inMenu();
  expect(new Set([flower, star, tab]).size).toBe(3);

  await page.keyboard.press("Control+z");
  await openIcons();
  await expect(icon("Star")).toBeChecked();
  await page.getByRole("button", { name: "Back", exact: true }).click();
}

test("an item's menu gives it an icon and another space", async ({ page }, testInfo) => {
  await openAddressOf(page, "Dinner menu");
  await expect(titleOf(page, "Dinner menu")).toBeVisible();
  const openMenuOfItem = () => moreFor(pageOf(page, "Dinner menu"), "page").click();
  await openMenuOfItem();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "item-menu");

  const icon = page
    .getByRole("dialog", { name: "Icon" })
    .getByRole("group", { name: "Suggested" })
    .getByRole("radio", { name: "Knife and fork" });
  await page.getByRole("button", { name: "Icon", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toBeHidden();
  await icon.click();
  await openMenuOfItem();
  await page.getByRole("button", { name: "Icon", exact: true }).click();
  await expect(icon).toBeChecked();

  await openMenuOfItem();
  await page.getByRole("button", { name: "Space: Christmas" }).click();
  await page
    .getByRole("dialog", { name: "Space" })
    .getByRole("radio", { name: "Garden" })
    .press("Space");
  await openMenuOfItem();
  await expect(page.getByRole("button", { name: "Space: Garden" })).toBeVisible();
});

test("deleting an item from its menu goes back to the page above, and Undo opens it again", async ({
  page,
}) => {
  await openAddressOf(page, "Order the goose");
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  await moreFor(pageOf(page, "Order the goose"), "page").click();
  await expect(page.getByRole("button", { name: "Icon", exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Delete", exact: true }).click();

  await expect(titleOf(page, "Order the goose")).toBeHidden();
  await expect(titleOf(page, "Christmas")).toBeVisible();
  await expect(rowOf(page, "Order the goose")).toBeHidden();
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
});

test("a page's menu closes before the page does, by a tap outside, Escape and Back", async ({
  page,
}) => {
  await goTo(page, "Christmas");
  await rowOf(page, "Dinner menu").click();
  const title = titleOf(page, "Dinner menu");
  await expect(title).toBeVisible();
  const menu = page.getByRole("group", { name: "This page" });
  const ways = [
    () => page.mouse.click(edgeOfPage, (page.viewportSize()?.height ?? 0) - edgeOfPage),
    () => page.keyboard.press("Escape"),
    () => page.goBack(),
  ];
  for (const close of ways) {
    await moreFor(pageOf(page, "Dinner menu"), "page").click();
    await expect(menu).toBeVisible();
    await close();
    await expect(menu).toBeHidden();
    await expect(title).toBeVisible();
  }
});

test("the places and the Budget's items have no menu", { tag: oneViewport }, async ({ page }) => {
  const menus = page.getByRole("button", { name: /^More for this/ });
  await goTo(page, "Garden");
  await expect(menus).toHaveCount(1);
  for (const place of ["Today", "Calendar", "Inbox", "Settings", "Budget"]) {
    await openMenu(page);
    await menuOf(page)
      .getByRole("button", { name: new RegExp(`^${place}`) })
      .click();
    await untilNothingMoves(page);
    await expect(menus).toHaveCount(0);
  }
  await openAddressOf(page, "Rent");
  await expect(titleOf(page, "Rent")).toBeVisible();
  await expect(menus).toHaveCount(0);
});

test("a space's name has only Undo and what stops typing over a phone's keyboard", {
  tag: onlyPhone,
}, async ({ page }) => {
  await goTo(page, "Garden");
  await titleOf(page, "Garden").click();
  const tools = page.getByRole("toolbar", { name: "Tools" }).getByRole("button");

  await expect(tools).toHaveCount(2);
  await expect(tools.nth(0)).toHaveAccessibleName("Undo the last thing");
  await expect(tools.nth(1)).toHaveAccessibleName("Stop typing");
});

test("a space's name has no toolbar with a mouse, and Ctrl Z takes back what was typed in it", {
  tag: onlyWide,
}, async ({ page }) => {
  await goTo(page, "Garden");
  const box = await titleOf(page, "Garden").boundingBox();
  await page.mouse.click((box?.x ?? 0) + 40, (box?.y ?? 0) + (box?.height ?? 0) / 2);
  const typedIn = page.locator("textarea:focus");
  await expect(typedIn).toHaveValue("Garden");
  await page.keyboard.press("End");
  await page.keyboard.type(" plans");
  await expect(typedIn).toHaveValue("Garden plans");
  await expect(page.getByRole("toolbar", { name: "Tools" })).toBeHidden();

  await page.keyboard.press("Control+z");
  await expect(typedIn).toHaveValue("Garden");
});

const edgeOfPage = 20;

function moreFor(within: Page | Locator, what: "space" | "page"): Locator {
  return within.getByRole("button", { name: `More for this ${what}` });
}
