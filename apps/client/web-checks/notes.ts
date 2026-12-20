import { expect, type Locator, type Page } from "@playwright/test";
import { onPhone, openCard, pullPaperOff } from "./moving";
import { saved } from "./sync-status";
import { boxOf, lyingStill, viewTitle } from "./tasks";

/** Opens the notebook of the space `space` on its own, unless its view was left on it: on a wide
 *  screen by giving it the whole width, and on a phone by tapping it in the corner, which lays it
 *  over the list. */
export async function openNotebookOf(page: Page, space: string) {
  await openCard(page, space);
  const wholeWidth = page.getByRole("button", { name: "Give the notebook the whole width" });
  const corner = notebookInCorner(page);
  const onItsOwn = notebookOnItsOwn(page);
  await expect(wholeWidth.or(corner).or(onItsOwn).first()).toBeVisible();
  if (await wholeWidth.isVisible()) await wholeWidth.click();
  else if (await corner.isVisible()) await corner.click();
  await expect(onItsOwn).toBeVisible();
  await expect(viewTitle(page)).toHaveText(space);
}

/** The notebook waiting in the corner of a space's view, or the Inbox's, on a phone, named by what
 *  its card says, such as "Notebook, 1 note". */
export function notebookInCorner(page: Page): Locator {
  return page.getByRole("button", { name: /^Notebook, / });
}

/** What shows only while a space's notebook is open on its own: the button that brings the list
 *  back on a wide screen, and on a phone, where the notebook lies over the list, the arrows that
 *  turn its pages in its title row. */
export function notebookOnItsOwn(page: Page): Locator {
  return onPhone(page)
    ? page.getByRole("button", { name: "Previous page" })
    : page.getByRole("button", { name: "Bring the list back beside the notebook" });
}

/** Puts the notebook opened on its own back: beside its space's list on a wide screen, and on a
 *  phone, pulled off the list into the corner. */
export async function putNotebookBack(page: Page) {
  if (onPhone(page)) await pullPaperOff(page);
  else await page.getByRole("button", { name: "Bring the list back beside the notebook" }).click();
  await expect(notebookOnItsOwn(page)).toBeHidden();
}

/** The notebook of the space `space` opened in front of the view, at a note opened from a
 *  sticker or a row. */
export function notebookLayer(page: Page, space: string): Locator {
  return page.getByRole("dialog", { name: `${space} notebook`, exact: true });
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

/** The button just inside the top corner of the page shown, named by the paper it's printed
 *  with, such as "Paper: Dotted", which shows only while a pointer is near it. */
export function paperButton(page: Page): Locator {
  return page.getByRole("button", { name: /^Paper: / });
}

/** How much of the page's paper button shows, from 0, nothing, while it's away, to 1, all of it,
 *  with the views around it faded as they are. */
export function paperButtonShows(page: Page): Promise<number> {
  return paperButton(page).evaluate((element) => {
    let shown = 1;
    for (let at: Element | null = element; at; at = at.parentElement) {
      shown *= Number(getComputedStyle(at).opacity);
    }
    return shown;
  });
}

/** The papers the page's paper button slides out, while they're out. */
export function papers(page: Page): Locator {
  return page.getByRole("radiogroup", { name: "The page's paper" });
}

/** Brings the papers out of the corner of the page shown, by moving the pointer beside its paper
 *  button, then onto it. */
export async function bringPapersOut(page: Page) {
  await lyingStill(paperButton(page));
  const button = await boxOf(paperButton(page));
  const middle = button.y + button.height / 2;
  await page.mouse.move(button.x - button.width / 2, middle, { steps: 4 });
  await expect.poll(() => paperButtonShows(page)).toBe(1);
  await page.mouse.move(button.x + button.width / 2, middle, { steps: 4 });
  await expect(papers(page)).toBeVisible();
}

/** Moves the pointer away from the page's corner, which puts its papers away. */
export async function leaveCorner(page: Page) {
  await page.mouse.move(1, (page.viewportSize()?.height ?? 2) - 1, { steps: 4 });
  await expect(papers(page)).toHaveCount(0);
}

/** Chooses the paper `name`, such as "Dotted", for the note page the open notebook shows, from
 *  the papers its corner's button slides out, and moves the pointer away again. */
export async function chooseGuides(page: Page, name: string) {
  await bringPapersOut(page);
  await papers(page)
    .getByRole("radio", { name: `${name} paper`, exact: true })
    .click();
  await expect(
    papers(page).getByRole("radio", { name: `${name} paper`, exact: true, checked: true }),
  ).toBeVisible();
  await leaveCorner(page);
}

/** Expects the note page the open notebook shows to be printed with the paper `name`, as its
 *  corner's button is named. */
export async function expectGuides(page: Page, name: string) {
  await expect(page.getByRole("button", { name: `Paper: ${name}`, exact: true })).toHaveCount(1);
}

/** Taps the paper of the notebook page `sheet` `at` a share of its width and height, where nothing
 *  is, once it lies still, since a touch on moving paper catches it, which puts the caret at the
 *  margin of the row there, and waits for it. */
export async function tapThePaper(page: Page, sheet: Locator, at = { x: 0.4, y: 0.3 }) {
  await lyingStill(sheet);
  const box = await boxOf(sheet);
  await page.mouse.click(box.x + box.width * at.x, box.y + box.height * at.y);
  await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
}

/** Double-clicks the open notebook page `sheet` on its desk, above its paper, which takes the page
 *  edge to edge, or once it lies edge to edge, on its strip there, which takes it back: a double
 *  tap on the paper would stick something. */
export async function doubleTapTheDesk(page: Page, sheet: Locator) {
  await lyingStill(sheet);
  const box = await boxOf(sheet);
  await page.mouse.dblclick(box.x + box.width / 2, box.y + 4);
}

/** Double-clicks the paper of the notebook page `sheet` `at` a share of its width and height, where
 *  nothing is, which lands a blank sticker there, and waits for the caret in it. */
export async function doubleTapThePaper(page: Page, sheet: Locator, at = { x: 0.5, y: 0.4 }) {
  await lyingStill(sheet);
  const box = await boxOf(sheet);
  await page.mouse.dblclick(box.x + box.width * at.x, box.y + box.height * at.y);
  await expect(blankSticker(page)).toBeFocused();
}

/** The blank sticker on the open page, whose words are what it becomes. */
export function blankSticker(page: Page): Locator {
  return page.getByRole("textbox", { name: "Stick something here" });
}

/** The list under the blank sticker on the open page. */
export function stickList(page: Page): Locator {
  return page.getByRole("menu", { name: "What to stick" });
}

/** Turns the wheel over the open notebook page `sheet` until its foot shows, as on a wide screen,
 *  where the page is taller than the view. */
export async function toTheFoot(page: Page, sheet: Locator) {
  await lyingStill(sheet);
  const box = await boxOf(sheet);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let turn = 0; turn < 10; turn++) await page.mouse.wheel(0, 200);
}

/** Types `text` on the open notebook page, `sheet`, after a tap on its paper near its top, or `at`
 *  a share of its width and height, finishes with Escape and waits until it's saved. */
export async function typeOn(
  page: Page,
  sheet: Locator,
  text: string,
  at?: { x: number; y: number },
) {
  await tapThePaper(page, sheet, at);
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: text, exact: true })).toBeVisible();
  await saved(page);
}

/** Sticks the task, event or note `title` on the open notebook page, `sheet`, with a blank sticker
 *  `at` a share of its width and height, near its foot unless it says otherwise: from the space
 *  `elsewhere`, when it isn't the notebook's. */
export async function stickOnNotebookPage(
  page: Page,
  sheet: Locator,
  title: string,
  elsewhere?: string,
  at = { x: 0.5, y: 0.75 },
) {
  await doubleTapThePaper(page, sheet, at);
  await page.keyboard.type(title);
  const name = elsewhere ? `${title}, in ${elsewhere}` : title;
  await stickList(page).getByRole("menuitem", { name, exact: true }).click();
  await expect(blankSticker(page)).toHaveCount(0);
}

/** Drags the sticker `sticker` with a mouse off the open notebook page `sheet`, onto its desk at
 *  its left edge, and lets it go there, which takes it off the page unless it's its item's place. */
export async function dropOffThePage(page: Page, sheet: Locator, sticker: Locator) {
  await lyingStill(sheet);
  const desk = await boxOf(sheet);
  const box = await boxOf(sticker);
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(desk.x + 4, from.y, { steps: 8 });
  await page.mouse.up();
}

/** The message at the foot of the view that says what was just done, such as with Undo. */
export function message(page: Page, said: string): Locator {
  return page.getByRole("status").filter({ hasText: said });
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

/** Makes a note named `note` in the notebook of `space`, its view open, with the task `task`'s
 *  sticker high on its first page, and leaves the notebook open on that page. */
export async function noteWithTask(page: Page, space: string, note: string, task: string) {
  await openNotebookOf(page, space);
  await newNote(page, note, () =>
    stickOnNotebookPage(page, freshPage(page), task, undefined, { x: 0.5, y: 0.3 }),
  );
  await expect(page.getByRole("button", { name: `Task: ${task}` })).toBeVisible();
  await lyingStill(notePage(page, note, 1));
}
