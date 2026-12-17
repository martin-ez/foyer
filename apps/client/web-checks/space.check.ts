import { expect, type Page, test } from "@playwright/test";
import { closeCapture } from "./capture";
import { onPhone } from "./moving";
import {
  freshPage,
  newNote,
  notebookInCorner,
  notebookOnItsOwn,
  openNotebookOf,
  putNotebookBack,
  typeOn,
} from "./notes";
import { openFoyerAgain } from "./pages";
import { saveScreenshot } from "./screenshot";
import { upToDate } from "./sync-status";
import {
  addDatedTask,
  addTask,
  bundleBuildTimeout,
  dayInBrowser,
  itemLayer,
  openFromList,
  openSpaceOfItsOwn,
  taskRow,
  viewTitle,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

test("shows a space's name with whoever sees it, its list and its notebook beside it, and captures from the list, or on a phone lays the notebook over the list from the corner, where its card says what's in it, and pulls it back off", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  const task = await addTask(page, `Plant the bulbs ${Date.now()}`);
  const capture = page.getByRole("button", { name: "Capture", exact: true });
  await expect(viewTitle(page)).toHaveText(space);
  await expect(page.getByRole("img", { name: /^Seen by / })).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "This space: rename, change its colour, show its done tasks or archive",
    }),
  ).toBeVisible();

  if (testInfo.project.name === "phone") {
    await expect(page.getByText("Personal", { exact: true }).filter({ visible: true })).toHaveCount(
      0,
    );
    const corner = notebookInCorner(page);
    await expect(corner).toHaveAccessibleName("Notebook, No notes yet");
    await expect(capture).toBeVisible();
    await saveScreenshot(page, testInfo, "space");

    await corner.click();
    await expect(notebookOnItsOwn(page)).toBeVisible();
    await expect(viewTitle(page)).toHaveText(space);
    await expect(page.getByText("Notebook", { exact: true }).filter({ visible: true })).toHaveCount(
      0,
    );
    await expect(page.getByRole("button", { name: `Back to ${space}` })).toHaveCount(0);
    await expect(corner).toHaveCount(0);
    await expect(capture).toBeHidden();
    await expect(
      page.getByText("Page 1 of 1", { exact: true }).filter({ visible: true }),
    ).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Turn to the next page" })).toHaveCount(0);
    await saveScreenshot(page, testInfo, "space-notebook-phone");
    const title = `Spring planting ${Date.now()}`;
    await newNote(page, title, "Tulips by the gate");
    await putNotebookBack(page);
    await expect(capture).toBeVisible();
    await expect(viewTitle(page)).toHaveText(space);
    await expect(corner).toHaveAccessibleName(`Notebook, 1 note · ${title}`);
    await expect(taskRow(page, task)).toBeVisible();
    await saveScreenshot(page, testInfo, "space-notebook-corner");
    return;
  }

  const notebookBar = page.getByRole("toolbar", { name: "The notebook" });
  await expect(freshPage(page)).toBeVisible();
  await expect(notebookBar.getByText("Page 1 of 1", { exact: true })).toBeVisible();
  await expect(taskRow(page, task)).toBeVisible();
  await saveScreenshot(page, testInfo, "space");
  const captureSheet = page.getByRole("dialog", { name: "Capture" });
  await capture.click();
  await expect(captureSheet.getByRole("textbox", { name: "Title" })).toBeFocused();
  await saveScreenshot(page, testInfo, "space-capturing");
  await closeCapture(page);

  await typeOn(page, freshPage(page), "Tulips by the gate");
  await notebookBar.getByRole("button", { name: "Give the notebook the whole width" }).click();
  await expect(viewTitle(page)).toHaveText(space);
  await expect(page.getByText("Notebook", { exact: true }).filter({ visible: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "New note" })).toBeVisible();
  await expect(taskRow(page, task)).toBeHidden();
  await expect(capture).toBeHidden();
  await saveScreenshot(page, testInfo, "space-notebook-whole-width");

  await putNotebookBack(page);
  await openFromList(page, task);
  await expect(itemLayer(page, task)).toBeVisible();
  await expect(page.getByRole("button", { name: "Tulips by the gate", exact: true })).toBeHidden();
  await saveScreenshot(page, testInfo, "space-task-open");
});

test("moves a space's list and its notebook's fresh page on to the next day once Foyer is opened again after midnight", async ({
  page,
}, testInfo) => {
  const real = new Date();
  await page.clock.install({
    time: new Date(real.getFullYear(), real.getMonth(), real.getDate(), 23, 57),
  });
  const space = await openSpaceOfItsOwn(page);
  const tomorrow = await dayInBrowser(page, 1);
  const task = await addDatedTask(page, tomorrow.date, {
    title: `Collect the parcel ${Date.now()}`,
  });
  const row = page.getByRole("listitem").filter({ hasText: task });
  await expect(row).toContainText(tomorrow.said);
  const [today, next] = [await noteDayInBrowser(page, 0), await noteDayInBrowser(page, 1)];
  if (onPhone(page)) await openNotebookOf(page, space);
  await expect(page.getByLabel(`Note, ${today.date}, page 1`, { exact: true })).toBeVisible();
  await expect(page.getByText(`${space} · ${today.weekday} ${today.date}`)).toBeVisible();

  await page.clock.fastForward("04:00");
  await page.clock.runFor(2000);
  await expect(page.getByLabel(`Note, ${today.date}, page 1`, { exact: true })).toBeVisible();
  await openFoyerAgain(page);
  await expect(page.getByLabel(`Note, ${next.date}, page 1`, { exact: true })).toBeVisible();
  await expect(page.getByText(`${space} · ${next.weekday} ${next.date}`)).toBeVisible();
  await upToDate(page);
  await saveScreenshot(page, testInfo, "space-after-midnight-notebook");
  if (onPhone(page)) await putNotebookBack(page);
  await expect(row).toContainText("Today");
  await saveScreenshot(page, testInfo, "space-after-midnight-list");
});

function noteDayInBrowser(page: Page, days: number): Promise<{ weekday: string; date: string }> {
  return page.evaluate((offset) => {
    const now = new Date();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const date = { day: "numeric", month: "long", year: "numeric" } as const;
    return {
      weekday: new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(day),
      date: new Intl.DateTimeFormat(undefined, date).format(day),
    };
  }, days);
}
