import { expect, type Page, test } from "@playwright/test";
import { memberOfItsOwn } from "./google-calendar";
import { openCard } from "./moving";
import { freshPage, newNote, typeOn } from "./notes";
import { saveScreenshot } from "./screenshot";
import { inboxMembers, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import { addDatedTask, addTask, bundleBuildTimeout, dayInBrowser, viewTitle } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

function inboxRow(page: Page, title: string) {
  return page.getByRole("list", { name: "Inbox" }).getByRole("listitem").filter({ hasText: title });
}

test("shows the Inbox as the member's own, with what waits to be sorted and since when it's overdue, its notebook beside the list or on a phone from a pad above it, and the capture button", async ({
  page,
}, testInfo) => {
  await signIn(page, memberOfItsOwn(inboxMembers, testInfo));
  await upToDate(page);
  await openCard(page, "Inbox");

  await expect(viewTitle(page)).toHaveText("Inbox");
  await expect(
    page.getByText("Only you · what has no space yet", { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(page.getByRole("img", { name: /^Seen by / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "This space: rename or archive" })).toHaveCount(0);

  const yesterday = await dayInBrowser(page, -1);
  const overdue = await addDatedTask(page, yesterday.date, {
    title: `Renew the car tax ${Date.now()}`,
  });
  const waiting = await addTask(page, `Light bulbs ${Date.now()}`);
  await expect(inboxRow(page, overdue)).toContainText(`since ${yesterday.said}`);
  await expect(inboxRow(page, waiting)).toBeVisible();
  await expect(page.getByRole("button", { name: "Capture a task" })).toBeVisible();

  if (testInfo.project.name === "phone") {
    const line = page.getByRole("button", { name: "Open the Inbox notebook", exact: true });
    await expect(line).toContainText("No notes yet");
    await saveScreenshot(page, testInfo, "inbox");

    await line.click();
    const back = page.getByRole("button", { name: "Back to Inbox", exact: true });
    await expect(back).toBeVisible();
    const title = `Quick notes ${Date.now()}`;
    await newNote(page, title, "chimney sweep: ask next door");
    await back.click();
    await expect(back).toBeHidden();
    await expect(line).toContainText(`1 note · changed today: ${title}`);
    await expect(inboxRow(page, waiting)).toBeVisible();
    await saveScreenshot(page, testInfo, "inbox-notebook-line");
    return;
  }

  const notebookBar = page.getByRole("toolbar", { name: "The notebook" });
  await expect(notebookBar.getByText("Page 1 of 1", { exact: true })).toBeVisible();
  await expect(freshPage(page)).toBeVisible();
  const written = "gift for Sam? a book, or a plant";
  await typeOn(page, freshPage(page), written);
  await saved(page);

  await page.reload();
  await upToDate(page);
  await expect(viewTitle(page)).toHaveText("Inbox");
  await expect(page.getByRole("button", { name: written, exact: true })).toBeVisible();
  await expect(inboxRow(page, overdue)).toContainText(`since ${yesterday.said}`);
  await saveScreenshot(page, testInfo, "inbox");
});
