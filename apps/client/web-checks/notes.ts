import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { memberOfItsOwn } from "./google-calendar";
import { openCard } from "./moving";
import { notebookMembers, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import { boxOf, createSpaceOfItsOwn, openSpace, viewTitle } from "./tasks";

/** Signs in as the Notebook's checks' member for this viewport, creates a space of the check's
 *  own and opens its list, and returns its name. */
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

/** Opens the notebook of the space `space` on its own, unless its view was left on it: on a wide
 *  screen by giving it the whole width, and on a phone from the line above the list, over which it
 *  rises. */
export async function openNotebookOf(page: Page, space: string) {
  await openCard(page, space);
  const wholeWidth = page.getByRole("button", { name: "Give the notebook the whole width" });
  const line = page.getByRole("button", { name: `Open the ${space} notebook`, exact: true });
  const onItsOwn = notebookOnItsOwn(page, space);
  await expect(wholeWidth.or(line).or(onItsOwn).first()).toBeVisible();
  if (await wholeWidth.isVisible()) await wholeWidth.click();
  else if (await line.isVisible()) await line.click();
  await expect(onItsOwn).toBeVisible();
  await expect(viewTitle(page)).toHaveText(space);
}

/** What puts the notebook of the space `space` back while it's open on its own: the button that
 *  brings the list back on a wide screen, and the way back to the space on a phone. */
export function notebookOnItsOwn(page: Page, space: string): Locator {
  return page
    .getByRole("button", { name: "Bring the list back beside the notebook" })
    .or(page.getByRole("button", { name: `Back to ${space}`, exact: true }));
}

/** Puts the notebook opened on its own back: beside its space's list on a wide screen, and on a
 *  phone, back down off the list. */
export async function putNotebookBack(page: Page) {
  const back = page.getByRole("button", { name: "Bring the list back beside the notebook" });
  if (await back.isVisible()) await back.click();
  else await page.getByRole("button", { name: /^Back to / }).click();
}

/** Expects the notebook of the space `space` to be open on a note opened from elsewhere: on its
 *  own over the space on a phone, and on a wide screen beside its list, unless it was left with
 *  the whole width. */
export async function expectNotebookOpened(page: Page, testInfo: TestInfo, space: string) {
  await expect(viewTitle(page)).toHaveText(space);
  if (testInfo.project.name === "phone") {
    await expect(page.getByRole("button", { name: `Back to ${space}`, exact: true })).toBeVisible();
  }
}

/** The menu of the note the open notebook shows, which is off on a fresh page. */
export function noteMenu(page: Page): Locator {
  return page.getByRole("button", { name: /^This note: / });
}

/** Chooses `item` from the menu of the note the open notebook shows, closing what the menu has
 *  open first. */
export async function chooseFromNoteMenu(page: Page, item: string) {
  const menu = noteMenu(page);
  if ((await menu.getAttribute("aria-expanded")) === "true") await menu.click();
  await menu.click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

/** Adds a page to the note the open notebook shows: with Add page on a wide screen, and from the
 *  note's menu on a phone. */
export async function addNotePage(page: Page) {
  const button = page.getByRole("button", { name: "Add page", exact: true });
  if (await button.isVisible()) await button.click();
  else await chooseFromNoteMenu(page, "Add a page");
}

/** Renames the note the open notebook shows to `title`, from its menu. */
export async function renameNote(page: Page, title: string) {
  await chooseFromNoteMenu(page, "Rename");
  await page.getByRole("textbox", { name: "Note title" }).fill(title);
  await page.getByRole("button", { name: "Save" }).click();
}

/** Expects the open notebook to show its fresh page, which isn't a note yet. */
export async function expectOnFreshPage(page: Page) {
  await expect(freshPage(page)).toBeVisible();
  await expect(noteMenu(page)).toBeDisabled();
}

/** The page of the note `title` at `number`, from 1. */
export function notePage(page: Page, title: string, number: number): Locator {
  return page.getByLabel(`${title}, page ${number}`, { exact: true }).last();
}

/** The open notebook's fresh page, which becomes a note once something is put on it. */
export function freshPage(page: Page): Locator {
  return page.getByLabel(/^Note, .+, page 1$/).last();
}

/** Types `text` on the open page, `sheet`, near its top-left corner, and waits until it's saved. */
export async function typeOn(page: Page, sheet: Locator, text: string) {
  await page.getByRole("button", { name: "Add text" }).click();
  await expect(page.getByText("Tap the page where the text goes.")).toBeVisible();
  const box = await boxOf(sheet);
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.3);
  await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
  await page.keyboard.type(text);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: text, exact: true })).toBeVisible();
  await saved(page);
}

/** Makes a note in the open notebook on its fresh page, by typing `first` on it or by doing what
 *  `first` does there, names it `title`, and waits until it's saved. */
export async function newNote(
  page: Page,
  title: string,
  first: string | (() => Promise<void>) = "First line",
) {
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  await (typeof first === "string" ? typeOn(page, freshPage(page), first) : first());
  await expect(noteMenu(page)).toBeEnabled();
  await renameNote(page, title);
  await expect(notePage(page, title, 1)).toBeVisible();
  await saved(page);
}
