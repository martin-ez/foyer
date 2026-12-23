import { expect, type Page, test } from "@playwright/test";
import { saveScreenshot } from "../screenshot";
import { holdingFingerOn, type Place } from "./fingers";
import { bundleBuildTimeout, goTo, openNewApp, untilNothingMoves } from "./new-app";

const housing = ["Housing", "Rent", "Electric company", "Water"];

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  await openNewApp(page);
  await goTo(page, "Budget");
});

test("a held line of the Budget goes into the kind it's dropped in, and Undo brings it back", async ({
  page,
}, testInfo) => {
  await drag(page, "Phone", "Marta’s salary", () =>
    saveScreenshot(page, testInfo, "new-app-budget-held"),
  );
  await expect(page.getByRole("status")).toContainText("“Phone” is in Income");
  await expect.poll(() => inOrder(page, "Expenses", "Phone")).toEqual(["Phone", "Expenses"]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => inOrder(page, "Expenses", "Phone")).toEqual(["Expenses", "Phone"]);
});

test("a held heading of the Budget takes its lines along, and reads as moved in a draft", async ({
  page,
}, testInfo) => {
  await page.getByRole("button", { name: "Drafts and earlier plans" }).last().click();
  await page.getByRole("button", { name: "Try some changes" }).click();
  await untilNothingMoves(page);
  await drag(page, "Housing", "Marta’s salary");
  await expect(page.getByRole("status")).toContainText("4 lines are in Income");
  await expect.poll(() => inOrder(page, "Expenses", ...housing)).toEqual([...housing, "Expenses"]);
  await expect(page.getByText("Moved from Expenses")).toHaveCount(3);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-budget-moved");
});

async function drag(page: Page, name: string, under: string, whileHeld = async () => {}) {
  const finger = await holdingFingerOn(page);
  await rowNamed(page, name).evaluate((row) => row.scrollIntoView({ block: "center" }));
  const [from, to] = [await placeOf(page, name), await placeOf(page, under)];
  await finger.hold(from);
  await finger.drag({ x: from.x, y: to.y + 20 }, 320);
  await whileHeld();
  await finger.lift();
}

async function inOrder(page: Page, ...names: string[]): Promise<string[]> {
  const rows = names.map(async (name) => ({ name, ...(await placeOf(page, name)) }));
  return (await Promise.all(rows)).sort((one, other) => one.y - other.y).map(({ name }) => name);
}

async function placeOf(page: Page, name: string): Promise<Place> {
  const box = await rowNamed(page, name).boundingBox();
  if (!box) throw new Error(`“${name}” isn't on the page.`);
  return { x: box.x + 40, y: box.y + box.height / 2 };
}

function rowNamed(page: Page, name: string) {
  const item = page.getByRole("link", { name, exact: true });
  return item.or(page.getByRole("heading", { name })).first();
}
