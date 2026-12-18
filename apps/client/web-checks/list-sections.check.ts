import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { weekdayDateInBrowser } from "./calendar-pages";
import { addCapturedEvent, captureEvent, pickDay, pickSpace } from "./capture";
import { connectAtFakeGoogle } from "./google-calendar";
import { newNote, notebookLayer, notePage, openNotebookOf } from "./notes";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addTask,
  bundleBuildTimeout,
  itemLayer,
  lyingStill,
  openSpace,
  openSpaceOfItsOwn,
} from "./tasks";

/** The names of the rows a space's section shows, such as "Note: Seed list, 1 page, changed
 *  today", in order. */
function rowsOf(page: Page, kind: "Note" | "Event"): Promise<string[]> {
  return page
    .getByRole("button", { name: new RegExp(`^${kind}: `) })
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("aria-label") ?? ""));
}

test("ends a space's list with its notes, folded, opens one in its notebook, and keeps the section open after a reload", async ({
  page,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 120_000);
  const space = await openSpaceOfItsOwn(page);
  await addTask(page, "Dig the east bed");
  await openNotebookOf(page, space);
  await newNote(page, "Seed list");
  await newNote(page, "Bed plan");
  await openSpace(page, space);
  const unfold = page.getByRole("button", { name: "Unfold Notes, 2", exact: true });
  const fold = page.getByRole("button", { name: "Fold Notes, 2", exact: true });

  await expect(unfold).toBeVisible();
  await expect(page.getByRole("button", { name: /^Unfold Events/ })).toBeHidden();
  await expect.poll(() => rowsOf(page, "Note")).toEqual([]);
  await saveScreenshot(page, testInfo, "list-sections-folded");

  await unfold.click();
  await expect(fold).toBeVisible();
  await expect
    .poll(() => rowsOf(page, "Note"))
    .toEqual(["Note: Bed plan, 1 page, changed today", "Note: Seed list, 1 page, changed today"]);
  await lyingStill(page.getByRole("button", { name: /^Note: Seed list/ }));
  await saveScreenshot(page, testInfo, "list-sections-notes");

  await page.getByRole("button", { name: /^Note: Seed list/ }).click();
  await expect(notebookLayer(page, space)).toBeVisible();
  await expect(notePage(page, "Seed list", 1)).toBeVisible();
  await page.getByRole("button", { name: `Close ${space} notebook`, exact: true }).click();
  await expect(notebookLayer(page, space)).toBeHidden();

  await page.reload();
  await upToDate(page);
  await openSpace(page, space);
  await expect(fold).toBeVisible();
  await fold.click();
  await expect(unfold).toBeVisible();
  await expect.poll(() => rowsOf(page, "Note")).toEqual([]);
});

test(
  "lists a space's events that haven't ended in its Events section, the soonest first, each opening its document",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    test.setTimeout(bundleBuildTimeout + 120_000);
    await signIn(page);
    await upToDate(page);
    await connectAtFakeGoogle(page, /^Continue as /);
    const stamp = Date.now();
    const later = `Garden centre trip ${stamp}`;
    const sooner = `Seed swap ${stamp}`;
    for (const [title, weeks] of [
      [later, 3],
      [sooner, 2],
    ] as const) {
      await captureEvent(page);
      await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
      await pickDay(page, await weekdayDateInBrowser(page, weeks, 5));
      await page.getByRole("checkbox", { name: "All day" }).click();
      await pickSpace(page, "Personal");
      await addCapturedEvent(page, title);
    }
    await saved(page);
    await openSpace(page, "Personal");

    await page.getByRole("button", { name: "Unfold Events, 2", exact: true }).click();

    await expect
      .poll(async () => (await rowsOf(page, "Event")).map((row) => row.split(", ")[0]))
      .toEqual([`Event: ${sooner}`, `Event: ${later}`]);
    await expect(
      page.getByRole("button", { name: new RegExp(`^Event: ${sooner}, All day, `) }),
    ).toBeVisible();
    await lyingStill(page.getByRole("button", { name: new RegExp(`^Event: ${later}`) }));
    await saveScreenshot(page, testInfo, "list-sections-events");

    await page.getByRole("button", { name: new RegExp(`^Event: ${sooner}`) }).click();
    await expect(itemLayer(page, sooner)).toBeVisible();
  },
);

test(
  "ends the Inbox's list with its notes too",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    test.setTimeout(bundleBuildTimeout + 90_000);
    await signIn(page);
    await upToDate(page);
    await openSpace(page, "Inbox");
    await addTask(page, "Reply to the school about the trip");
    await openNotebookOf(page, "Inbox");
    await newNote(page, "Packing list");
    await openSpace(page, "Inbox");

    await page.getByRole("button", { name: "Unfold Notes, 1", exact: true }).click();

    await expect
      .poll(() => rowsOf(page, "Note"))
      .toEqual(["Note: Packing list, 1 page, changed today"]);
    await lyingStill(page.getByRole("button", { name: /^Note: Packing list/ }));
    await saveScreenshot(page, testInfo, "list-sections-inbox");
  },
);
