import { expect, test } from "@playwright/test";
import {
  freshPage,
  newNote,
  openSpaceOfItsOwnAsNotebookMember,
  putNotebookBack,
  typeOn,
} from "./notes";
import { saveScreenshot } from "./screenshot";
import { addTask, bundleBuildTimeout, taskRow, viewTitle } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

test("shows a space's name with whoever sees it, its list and its notebook beside it, and captures from the list, or on a phone opens the notebook from a line above the list that says what's in it", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwnAsNotebookMember(page, testInfo);
  const task = await addTask(page, `Plant the bulbs ${Date.now()}`);
  const capture = page.getByRole("button", { name: "Capture a task" });
  await expect(viewTitle(page)).toHaveText(space);
  await expect(page.getByRole("img", { name: /^Seen by / })).toBeVisible();
  await expect(page.getByRole("button", { name: "This space: rename or archive" })).toBeVisible();

  if (testInfo.project.name === "phone") {
    await expect(page.getByText("Personal", { exact: true }).filter({ visible: true })).toHaveCount(
      1,
    );
    const line = page.getByRole("button", { name: `Open the ${space} notebook`, exact: true });
    await expect(line).toContainText("No notes yet");
    await expect(capture).toBeVisible();
    await saveScreenshot(page, testInfo, "space");

    await line.click();
    const back = page.getByRole("button", { name: `Back to ${space}`, exact: true });
    await expect(back).toBeVisible();
    await expect(viewTitle(page)).toHaveText(space);
    await expect(page.getByText("Notebook", { exact: true }).filter({ visible: true })).toHaveCount(
      1,
    );
    await expect(line).toBeHidden();
    await expect(capture).toBeHidden();
    await expect(
      page.getByText("Page 1 of 1", { exact: true }).filter({ visible: true }),
    ).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Turn to the next page" })).toHaveCount(0);
    await saveScreenshot(page, testInfo, "space-notebook-phone");
    const title = `Spring planting ${Date.now()}`;
    await newNote(page, title, "Tulips by the gate");
    await back.click();
    await expect(back).toBeHidden();
    await expect(capture).toBeVisible();
    await expect(viewTitle(page)).toHaveText(space);
    await expect(line).toContainText(`1 note · changed today: ${title}`);
    await expect(taskRow(page, task)).toBeVisible();
    await saveScreenshot(page, testInfo, "space-notebook-line");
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
  await captureSheet.getByRole("button", { name: "Close" }).click();
  await expect(captureSheet).toBeHidden();

  await typeOn(page, freshPage(page), "Tulips by the gate");
  await notebookBar.getByRole("button", { name: "Give the notebook the whole width" }).click();
  await expect(viewTitle(page)).toHaveText(space);
  await expect(page.getByText("Notebook", { exact: true }).filter({ visible: true })).toHaveCount(
    1,
  );
  await expect(page.getByRole("button", { name: "New note" })).toBeVisible();
  await expect(taskRow(page, task)).toBeHidden();
  await expect(capture).toBeHidden();
  await saveScreenshot(page, testInfo, "space-notebook-whole-width");

  await putNotebookBack(page);
  await taskRow(page, task).click();
  await expect(viewTitle(page)).toHaveText(task);
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(task);
  await expect(page.getByRole("button", { name: "Tulips by the gate", exact: true })).toBeHidden();
  await saveScreenshot(page, testInfo, "space-task-open");
});
