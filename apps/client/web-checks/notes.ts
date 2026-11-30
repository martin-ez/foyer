import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { memberOfItsOwn } from "./google-calendar";
import { notebookMembers, signIn } from "./sign-in";
import { bundleBuildTimeout, createSpaceOfItsOwn, openSpace, pageTitle } from "./tasks";

/** Waits until the household is up to date. */
export async function upToDate(page: Page) {
  await expect(page.getByText("Up to date")).toBeVisible({ timeout: bundleBuildTimeout });
}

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

/** Opens the notebook of the space `space`. */
export async function openNotebookOf(page: Page, space: string) {
  await page.getByRole("tab", { name: "Notebook" }).click();
  await page.getByRole("button", { name: "Notebooks" }).click();
  await page.getByRole("checkbox", { name: `${space} notebook` }).click();
  await expect(pageTitle(page)).toHaveText(`${space} notebook`);
}

/** The page of the note `title` at `number`, from 1. */
export function notePage(page: Page, title: string, number: number): Locator {
  return page.getByLabel(`${title}, page ${number}`, { exact: true }).last();
}

/** Waits until the household has saved every change. */
export async function saved(page: Page) {
  await expect(page.getByText(/not saved yet|Couldn't save/)).toBeHidden();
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
