import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { memberOfItsOwn } from "./google-calendar";
import { openCard } from "./moving";
import { notebookMembers, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import { createSpaceOfItsOwn, openSpace, pageTitle } from "./tasks";

/** Signs in as the Notebook's checks' member for this viewport, creates a space of the check's
 *  own and opens its page, and returns its name. */
export async function openSpaceOfItsOwnAsNotebookMember(
  page: Page,
  testInfo: TestInfo,
): Promise<string> {
  await signIn(page, memberOfItsOwn(notebookMembers, testInfo));
  await upToDate(page);
  const space = await createSpaceOfItsOwn(page);
  await openSpace(page, space);
  return space;
}

/** Opens the notebook of the space `space`, from its view, unless its view was left on it. */
export async function openNotebookOf(page: Page, space: string) {
  await openCard(page, space);
  const show = page.getByRole("button", { name: "Notebook", exact: true });
  if (await show.isVisible()) await show.click();
  await expect(pageTitle(page)).toHaveText(`${space} notebook`);
}

/** Opens every space's notes together, from the notebook of the space `space`. */
export async function openAllNotes(page: Page, space: string) {
  await openNotebookOf(page, space);
  await page.getByRole("button", { name: "Notebooks" }).click();
  await page.getByRole("checkbox", { name: "All notes" }).click();
  await expect(pageTitle(page)).toHaveText("Notebook");
}

/** The page of the note `title` at `number`, from 1. */
export function notePage(page: Page, title: string, number: number): Locator {
  return page.getByLabel(`${title}, page ${number}`, { exact: true }).last();
}

/** Makes a note in the open notebook, named `title`, and waits until it's saved. */
export async function newNote(page: Page, title: string) {
  await page.getByRole("button", { name: "New note" }).click();
  await expect(page.getByLabel("Note title")).toHaveValue(/^Note, /);
  await page.getByLabel("Note title").fill(title);
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await saved(page);
}
