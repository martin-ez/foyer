import { expect, test } from "@playwright/test";
import { show } from "./calendar-pages";
import { openCard } from "./moving";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import { bundleBuildTimeout, openApp, openSpaceOfItsOwn, viewTitle } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

test("names the Calendar's day, week and month, and offers Today away from today", async ({
  page,
}, testInfo) => {
  await openApp(page);
  await openCard(page, "Calendar");
  const title = page.getByRole("heading");
  const today = page.getByRole("button", { name: "Today", exact: true });
  const wide = testInfo.project.name !== "phone";
  const { tomorrow, month, days } = await page.evaluate((wide) => {
    const now = new Date();
    const monday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - ((now.getDay() + 6) % 7),
    );
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    const acrossYears = monday.getFullYear() !== sunday.getFullYear();
    const day = new Intl.DateTimeFormat(undefined, {
      day: "numeric",
      month: wide ? "long" : "short",
      ...(acrossYears ? { year: "numeric" } : null),
    });
    const parts = new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      day: "numeric",
      month: "long",
    }).formatToParts(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    const part = (type: string) => parts.find((found) => found.type === type)?.value;
    return {
      tomorrow: `${part("weekday")} ${part("day")} ${part("month")}`,
      month: new Intl.DateTimeFormat(undefined, { month: "long" }).format(now),
      days: `${day.format(monday)} – ${day.format(sunday)}`,
    };
  }, wide);

  await expect(title).toHaveText("Today");
  await expect(today).toBeHidden();
  const views = page.getByRole("radiogroup", { name: "Show a day, a week or a month" });
  if (wide) await expect(views.getByRole("radio", { name: "Day", checked: true })).toBeVisible();
  else await expect(views).toHaveCount(0);

  await page.getByRole("button", { name: "Next day" }).click();
  await expect(title).toHaveText("Tomorrow");
  await expect(page.getByText(tomorrow, { exact: true })).toBeVisible();
  await expect(today).toBeVisible();
  await saveScreenshot(page, testInfo, "title-row-another-day");
  await today.click();
  await expect(title).toHaveText("Today");
  await expect(today).toBeHidden();

  await show(page, "Week");
  await expect(title).toHaveText("This week");
  await expect(page.getByText(days, { exact: true })).toBeVisible();
  if (wide) await expect(views.getByRole("radio", { name: "Week", checked: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "title-row-week");
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  await expect(title).toHaveText("Next week");
  await page.getByRole("button", { name: "Previous week" }).click();
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(title).toHaveText("Last week");
  await today.click();
  await expect(title).toHaveText("This week");

  await show(page, "Month");
  await expect(title).toHaveText(month);
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(title).not.toHaveText(month);
  await expect(today).toBeVisible();
  await saveScreenshot(page, testInfo, "title-row-month");
});

test("holds the Calendar's week's page tools in its title row, where the text's tools take the arrows' place while text is placed, and on a wide screen the month's", async ({
  page,
}, testInfo) => {
  await openApp(page);
  await openCard(page, "Calendar");
  await show(page, "Week");
  const addText = page.getByRole("button", { name: "Add text" });
  const nextWeek = page.getByRole("button", { name: "Next week", exact: true });
  await expect(addText).toBeVisible();
  await expect(nextWeek).toBeVisible();

  await addText.click();
  await expect(page.getByText("Tap the page where the text goes.")).toBeVisible();
  await expect(nextWeek).toHaveCount(0);
  await saveScreenshot(page, testInfo, "title-row-week-placing-text");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(nextWeek).toBeVisible();
  await expect(addText).toBeVisible();

  if (testInfo.project.name === "phone") return;
  await show(page, "Month");
  await expect(addText).toBeVisible();
  await expect(page.getByRole("button", { name: "Next month" })).toBeVisible();
});

test("says who sees a space, renames and archives it from its menu, and restores it", async ({
  page,
}, testInfo) => {
  const name = await openSpaceOfItsOwn(page);
  await expect(page.getByRole("img", { name: /^Seen by / })).toBeVisible();
  if (testInfo.project.name === "phone") {
    await expect(page.getByText("Personal", { exact: true })).toBeVisible();
  }

  const menuName = "This space: rename or archive";
  const menu = page.getByRole("button", { name: menuName });
  const archive = page.getByRole("menuitem", { name: "Archive" });
  await menu.click();
  await expect(archive).toBeVisible();
  await expect(page.getByRole("button", { name: menuName, expanded: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "space-menu");
  await menu.click();
  await expect(archive).toBeHidden();
  await expect(page.getByRole("button", { name: menuName, expanded: false })).toBeVisible();

  const rename = async (from: string) => {
    await menu.click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    return page.getByLabel(`New name for ${from}`);
  };
  let field = await rename(name);
  await field.fill("Personal");
  await expect(page.getByText("Another space you see is called “Personal”.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(field).toBeHidden();
  await expect(viewTitle(page)).toHaveText(name);

  field = await rename(name);
  const renamed = `${name} renamed`;
  await field.fill(renamed);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(viewTitle(page)).toHaveText(renamed);
  field = await rename(renamed);
  await field.fill(`${name} again`);
  await field.press("Enter");
  await expect(viewTitle(page)).toHaveText(`${name} again`);
  await saved(page);

  await menu.click();
  await archive.click();
  await expect(viewTitle(page)).toHaveText(`${name} again`);
  await expect(page.getByText("Archived · restore it to change it")).toBeVisible();
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "New task", exact: true })).toHaveCount(0);
  await saveScreenshot(page, testInfo, "title-row-archived");
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(menu).toBeVisible();
  await expect(page.getByRole("textbox", { name: "New task", exact: true })).toBeVisible();
  await saved(page);

  await openCard(page, "Inbox");
  await expect(page.getByText("Only you · what has no space yet")).toBeVisible();
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole("img", { name: /^Seen by / })).toHaveCount(0);
  await saveScreenshot(page, testInfo, "title-row-inbox");
});
