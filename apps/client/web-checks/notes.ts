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
 *  screen by giving it the whole width, and on a phone from the line above the list. */
export async function openNotebookOf(page: Page, space: string) {
  await openCard(page, space);
  const wholeWidth = page.getByRole("button", { name: "Give the notebook the whole width" });
  const line = page.getByRole("button", { name: `Open the ${space} notebook`, exact: true });
  const title = page
    .getByRole("heading")
    .filter({ hasText: new RegExp(`^${escaped(`${space} notebook`)}$`) });
  await expect(wholeWidth.or(line).or(title).first()).toBeVisible();
  if (await wholeWidth.isVisible()) await wholeWidth.click();
  else if (await line.isVisible()) await line.click();
  await expect(viewTitle(page)).toHaveText(`${space} notebook`);
}

/** Puts the notebook opened on its own back: beside its space's list on a wide screen, and behind
 *  the list on a phone. */
export async function putNotebookBack(page: Page) {
  const back = page.getByRole("button", { name: "Bring the list back beside the notebook" });
  if (await back.isVisible()) await back.click();
  else await page.getByRole("button", { name: "Hide notebook" }).click();
}

/** Expects the notebook of the space `space` to be open on a note opened from elsewhere: on its
 *  own on a phone, and on a wide screen beside its list, under the space's name, unless it was
 *  left with the whole width. */
export async function expectNotebookOpened(page: Page, testInfo: TestInfo, space: string) {
  const onItsOwn = `${space} notebook`;
  const phone = testInfo.project.name === "phone";
  await expect(viewTitle(page)).toHaveText(
    phone ? onItsOwn : new RegExp(`^(${escaped(space)}|${escaped(onItsOwn)})$`),
  );
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The page of the note `title` at `number`, from 1. */
export function notePage(page: Page, title: string, number: number): Locator {
  return page.getByLabel(`${title}, page ${number}`, { exact: true }).last();
}

/** The open notebook's fresh page, which becomes a note once something is put on it. */
export function freshPage(page: Page): Locator {
  return page.getByLabel(/^Note, .+, page 1$/).last();
}

/** What the open notebook says above a fresh page. */
export function aboutFreshPage(page: Page, space: string): Locator {
  return page.getByText(`A new page in ${space}. It's kept once something is put on it.`, {
    exact: true,
  });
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

/** Makes a note in the open notebook of the space `space` on its fresh page, by typing `first` on
 *  it or by doing what `first` does there, names it `title`, and waits until it's saved. */
export async function newNote(
  page: Page,
  space: string,
  title: string,
  first: string | (() => Promise<void>) = "First line",
) {
  const newOne = page.getByRole("button", { name: "New note" });
  if (await newOne.isEnabled()) await newOne.click();
  await expect(aboutFreshPage(page, space)).toBeVisible();
  await (typeof first === "string" ? typeOn(page, freshPage(page), first) : first());
  const titleField = page.getByRole("textbox", { name: "Note title" });
  await expect(titleField).toHaveValue(/^Note, /);
  await titleField.fill(title);
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(notePage(page, title, 1)).toBeVisible();
  await saved(page);
}
