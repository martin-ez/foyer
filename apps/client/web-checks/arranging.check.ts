import { expect, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  changesWaiting,
  goTo,
  hasColumns,
  menuOf,
  moveCaretTo,
  openApp,
  rowOf,
  stopTyping,
  tapIn,
  titleOf,
  untilNothingMoves,
} from "./app";
import { holdingFingerOn, type Place } from "./fingers";
import { saveScreenshot } from "./screenshot";

const seeds = "Order seeds for spring";
const pots = "Bring the lemon pots inside";
const beds = "Beds for next year";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  await openApp(page);
  await goTo(page, "Garden");
});

test("a held line goes where it's dragged, without a message, and Ctrl Z brings it back", async ({
  page,
}, testInfo) => {
  const finger = await holdingFingerOn(page);
  const [from, to] = [await middleOf(page, seeds), await middleOf(page, pots)];
  await finger.hold(from, seeds);
  await finger.drag({ x: from.x, y: to.y - 30 }, 320);
  await saveScreenshot(page, testInfo, "row-held");
  await finger.lift();
  await expect.poll(() => itemsInOrder(page)).toEqual([seeds, pots, beds]);
  await expect(page.getByText(`“${seeds}” moved`)).toBeAttached();
  await expect(page.getByRole("status")).toBeEmpty();
  await page.keyboard.press("Control+z");
  await expect.poll(() => itemsInOrder(page)).toEqual([pots, seeds, beds]);
});

test("a held line dragged to a space, in the menu or along the bottom of a phone, goes there", async ({
  page,
}) => {
  const finger = await holdingFingerOn(page);
  await finger.hold(await middleOf(page, seeds), seeds);
  const home = hasColumns(page)
    ? menuOf(page).getByRole("button", { name: "Home" })
    : page.getByRole("group", { name: "Move to a space" }).getByText("Home");
  await expect(home).toBeVisible();
  const box = await home.boundingBox();
  await finger.drag({ x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + 4 }, 480);
  await finger.lift();
  await expect(page.getByRole("status")).toContainText(`“${seeds}” is in Home`);
  await expect(rowOf(page, seeds)).toHaveCount(0);
  await goTo(page, "Home");
  await expect(rowOf(page, seeds)).toBeAttached();
});

test("lines held and let go are chosen, and are deleted together", async ({ page }, testInfo) => {
  const finger = await holdingFingerOn(page);
  await finger.hold(await middleOf(page, seeds), seeds);
  await finger.lift();
  const tools = page.getByRole("toolbar", { name: "Chosen lines" });
  await expect(tools.getByText("1 selected")).toBeVisible();
  const other = await middleOf(page, beds);
  await page.touchscreen.tap(other.x, other.y);
  await expect(tools.getByText("2 selected")).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "chosen");

  await tools.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("status")).toContainText("2 lines deleted");
  expect(await itemsInOrder(page)).toEqual([pots]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => itemsInOrder(page)).toEqual([pots, seeds, beds]);
});

test("holding the row that says what's coming up doesn't take its line", async ({ page }) => {
  const finger = await holdingFingerOn(page);
  const box = await rowOf(page, pots).boundingBox();
  const at = { x: (box?.x ?? 0) + 120, y: (box?.y ?? 0) + 20 };
  await finger.press(at);
  await finger.drag(at, 640);
  await finger.lift();

  await expect(titleOf(page, pots)).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Chosen lines" })).toBeHidden();
});

test("a line held on Today stays when it's dropped on the list, and goes to another day from the bar", async ({
  page,
}, testInfo) => {
  const [plumber, books] = ["Pay the plumber", "Take back the library books"];
  await goTo(page, "Today");
  await untilNothingMoves(page);
  const finger = await holdingFingerOn(page);
  const from = await middleOf(page, plumber);
  await finger.hold(from, plumber);
  await finger.drag({ x: from.x, y: from.y - 160 }, 320);
  await finger.lift();
  const tools = page.getByRole("toolbar", { name: "Chosen lines" });
  await expect(tools).toBeHidden();
  await expect.poll(() => changesWaiting(page)).toBe(0);
  await untilNothingMoves(page);
  const saidOnceDropped = await page.getByRole("status").textContent();
  expect(saidOnceDropped).toBe("");

  await finger.hold(await middleOf(page, plumber), plumber);
  await finger.lift();
  await expect(tools.getByText("1 selected")).toBeVisible();
  const other = await middleOf(page, books);
  await page.touchscreen.tap(other.x, other.y);
  const anotherDay = tools.getByRole("button", { name: "Another day" });
  await anotherDay.tap();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "another-day");
  await page.keyboard.press("Escape");
  await expect(tools.getByRole("grid")).toHaveCount(0);
  await expect(tools.getByText("2 selected")).toBeVisible();

  await anotherDay.tap();
  await tools.getByRole("button", { name: /pick another month/ }).tap();
  await tools.getByRole("button", { name: "The year after" }).tap();
  await tools.getByRole("option", { name: /^January/ }).tap();
  await tools.getByRole("gridcell", { name: /\b15 January/ }).tap();
  await expect(page.getByRole("status")).toContainText("2 lines are on");
  await expect(rowOf(page, plumber)).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).tap();
  await expect(rowOf(page, plumber)).toBeVisible();
  await expect(rowOf(page, books)).toBeVisible();
});

test("Ctrl Z takes back what was typed, then the line moved before it", async ({ page }) => {
  const finger = await holdingFingerOn(page);
  const [from, to] = [await middleOf(page, seeds), await middleOf(page, pots)];
  await finger.hold(from, seeds);
  await finger.drag({ x: from.x, y: to.y - 30 }, 320);
  await finger.lift();
  await expect.poll(() => itemsInOrder(page)).toEqual([seeds, pots, beds]);

  await tapIn(page, "Nothing much");
  await moveCaretTo(page, "end");
  await page.keyboard.type(" Nor the roses.");
  await page.keyboard.press("Control+z");
  await expect(page.locator("textarea:focus")).toHaveValue(/except the pots\.$/);
  await stopTyping(page);
  await page.keyboard.press("Control+z");
  await expect.poll(() => itemsInOrder(page)).toEqual([pots, seeds, beds]);
});

test("an item is linked by its name, and says where it's mentioned", async ({ page }, testInfo) => {
  await tapIn(page, "Nothing much");
  await moveCaretTo(page, "end");
  await page.keyboard.type(" See @boiler");
  const list = page.getByRole("listbox", { name: "What to link" });
  await expect(list.getByRole("option", { name: /Boiler service/ })).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "linking");
  await page.keyboard.press("Enter");
  await stopTyping(page);

  await page.getByRole("link", { name: "Boiler service" }).click();
  await expect(titleOf(page, "Boiler service")).toBeVisible();
  const mentions = page.getByRole("group", { name: "Mentioned in" });
  await expect(mentions.getByRole("link", { name: "Garden" })).toBeAttached();
  await page.goBack();
  await expect(titleOf(page, "Garden")).toBeVisible();
});

/** Where the line of an item is, which is below the row that says it's coming up. */
async function middleOf(page: Page, name: string): Promise<Place> {
  const line = page.getByRole("link", { name: new RegExp(`^${name}`) }).last();
  const box = await line.boundingBox();
  if (!box) throw new Error(`“${name}” isn't on the page.`);
  return { x: box.x + Math.min(box.width / 2, 120), y: box.y + box.height / 2 };
}

/** The names of the lines in order, without the row that says what's coming up, which is above. */
function itemsInOrder(page: Page): Promise<string[]> {
  const rows = page.getByRole("link", { name: new RegExp(`^(${[seeds, pots, beds].join("|")})`) });
  return rows.evaluateAll(
    (all, names) => {
      const top = (row: Element) => row.getBoundingClientRect().top;
      return all
        .toSorted((a, b) => top(a) - top(b))
        .map((row) => row.ariaLabel ?? row.textContent)
        .map((says) => names.find((name) => says.startsWith(name)) ?? "")
        .filter((name, index, shown) => shown.lastIndexOf(name) === index);
    },
    [seeds, pots, beds],
  );
}
