import { randomUUID } from "node:crypto";
import { errors, expect, type Locator, type Page } from "@playwright/test";
import { captureField, captureSheet, closeCapture, openCapture } from "./capture";
import { dayOnMonth, pickOnMonth } from "./month-picker";
import { allCardsHeading, card, onPhone, openCard, pullPaperOff, showAllCards } from "./moving";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";

/** How long the first visit may wait while Expo builds the app's bundle. */
export const bundleBuildTimeout = 120_000;

/** Signs in, and waits until the household is up to date. */
export async function openApp(page: Page) {
  await signIn(page);
  await upToDate(page);
}

/** Makes a space named `name`, shared or personal, with New space among all the cards, and waits
 *  until it's saved. Leaves the view it was on in front. */
export async function createSpace(page: Page, name: string, kind: "shared" | "personal") {
  await showAllCards(page);
  await page.getByRole("button", { name: "New space" }).click();
  await page.getByLabel("Space name").fill(name);
  await page.getByRole("button", { name: `Create ${kind}` }).click();
  await expect(card(page, name)).toBeAttached();
  await saved(page);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(allCardsHeading(page)).toBeHidden();
}

/** Creates a personal space with a name of its own, and returns its name once it's saved. Leaves
 *  the view it was on in front. */
export async function createSpaceOfItsOwn(page: Page): Promise<string> {
  const name = `Space ${randomUUID().slice(0, 8)}`;
  await createSpace(page, name, "personal");
  return name;
}

/** Opens the space `name`'s view, on its list, bringing the list back if its notebook was left
 *  on its own: beside it on a wide screen, and on a phone, where the notebook lay over the list
 *  with its arrows in the title row, by pulling the notebook off. */
export async function openSpace(page: Page, name: string) {
  await openCard(page, name);
  const back = onPhone(page)
    ? page.getByRole("button", { name: "Previous page" })
    : page.getByRole("button", { name: "Bring the list back beside the notebook" });
  if (await back.isVisible()) {
    if (onPhone(page)) await pullPaperOff(page);
    else await back.click();
  }
  await expect(back).toBeHidden();
  await expect(viewTitle(page)).toHaveText(name);
}

/** Signs in, creates a space of the check's own and opens its list, and returns its name. */
export async function openSpaceOfItsOwn(page: Page): Promise<string> {
  await openApp(page);
  const name = await createSpaceOfItsOwn(page);
  await openSpace(page, name);
  return name;
}

/** The open space's menu, at the end of its title row, to rename it, change its colour or archive
 *  it. */
export function spaceMenu(page: Page): Locator {
  return page.getByRole("button", {
    name: "This space: rename, change its colour, show its done tasks or archive",
  });
}

/** Opens the space `name`'s view and its menu, which also says where its Google calendar stands. */
export async function openSpaceMenu(page: Page, name: string) {
  await openSpace(page, name);
  await spaceMenu(page).click();
  await expect(spaceMenu(page)).toHaveAttribute("aria-expanded", "true");
}

/** Archives the space `name` from its menu, leaving its view in front, read-only. */
export async function archiveSpace(page: Page, name: string) {
  await openSpaceMenu(page, name);
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByRole("button", { name: "Restore" })).toBeVisible();
}

/** The open view's title, such as "Inbox". */
export function viewTitle(page: Page): Locator {
  return page.getByRole("heading").first();
}

/** `words` printed under the open view's title, such as the day the Calendar shows, and not the
 *  same words in a toolbar, such as the bar of a page beside the view. */
export function underViewTitle(page: Page, words: string): Locator {
  return page.getByText(words, { exact: true }).and(page.locator(":not([role='toolbar'] *)"));
}

/** Adds a task with a title of its own to the open space with the capture, and returns the title
 *  once it's saved. */
export async function addTask(
  page: Page,
  title = `Water the plants ${Date.now()}`,
): Promise<string> {
  await captureTask(page, title);
  await expect(taskRow(page, title)).toBeVisible();
  await saved(page);
  return title;
}

/** Adds the task `title` with the capture, where the view in front starts it, and closes the
 *  capture once it says where the task went, without waiting for it to be saved. */
export async function captureTask(page: Page, title: string) {
  await openCapture(page);
  await captureField(page).fill(title);
  await captureField(page).press("Enter");
  await expect(captureSheet(page).getByRole("status")).toHaveText(
    new RegExp(`^“${escaped(title)}” is in `),
  );
  await closeCapture(page);
}

/** Another tab signed in as the same member, so another of their devices, on the list of the
 *  space `name`. */
export async function sameMemberOnAnotherDevice(page: Page, name: string): Promise<Page> {
  const other = await page.context().newPage();
  await openApp(other);
  await openSpace(other, name);
  return other;
}

/** A task's row in the open view's lists, which opens the task when tapped. */
export function taskRow(page: Page, title: string): Locator {
  const row = page
    .getByRole("listitem")
    .filter({ hasText: title, hasNot: page.getByRole("textbox") })
    .getByRole("button")
    .first();
  return row.or(taskLine(page, title));
}

/** The line of the task `title` in a space's list, where its title is typed. */
export function taskLine(page: Page, title: string): Locator {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByRole("checkbox", { name: `Done: ${title}`, exact: true }) })
    .getByRole("textbox", { name: "Task", exact: true });
}

/** Opens the item `title` from the list in front: from its row, or in a space's list, from the
 *  round button beside a task's title once the caret is in it, or by a note's or event's title. */
export async function openFromList(page: Page, title: string) {
  const line = taskLine(page, title);
  if (await line.isVisible()) {
    await clickWords(line);
    await page.getByRole("button", { name: `Open ${title}`, exact: true }).click();
    return;
  }
  await taskRow(page, title).click();
}

/** Puts the caret at the start of the words of the line `line`, clear of the round button beside a
 *  task's title, which opens the task. */
export async function clickWords(line: Locator) {
  const height = (await line.boundingBox())?.height ?? 0;
  await line.click({ position: { x: 1, y: height / 2 } });
}

/** The lines of the space `space`'s list, in order: a task's title after "[ ] ", or "[x] " once
 *  it's done, a note's or an event's title, and any other line's words as typed. Reads the list
 *  again when a line comes or goes while it reads, such as a done task folding away. */
export async function listLines(page: Page, space: string): Promise<string[]> {
  const items = page.getByRole("list", { name: space }).getByRole("listitem");
  for (;;) {
    const lines = await linesUnlessChanged(items);
    if (lines !== undefined) return lines;
  }
}

const lineGoneTimeout = 1_000;

async function linesUnlessChanged(items: Locator): Promise<string[] | undefined> {
  const lines: string[] = [];
  try {
    for (const item of await items.all()) lines.push(await lineOf(item));
  } catch (error) {
    if (error instanceof errors.TimeoutError) return undefined;
    throw error;
  }
  return lines.length === (await items.count()) ? lines : undefined;
}

async function lineOf(item: Locator): Promise<string> {
  const words = await wordsOfLine(item);
  const tick = item.getByRole("checkbox");
  if ((await tick.count()) === 0) return words;
  const done = await tick.first().isChecked({ timeout: lineGoneTimeout });
  return `${done ? "[x]" : "[ ]"} ${words}`;
}

async function wordsOfLine(line: Locator): Promise<string> {
  const timeout = lineGoneTimeout;
  const field = line.getByRole("textbox");
  if ((await field.count()) > 0) return field.first().inputValue({ timeout });
  const title = line.getByRole("button", { name: /^(Note|Event): / });
  if ((await title.count()) > 0) return (await title.first().textContent({ timeout })) ?? "";
  return (await line.textContent({ timeout })) ?? "";
}

/** A task's sticker on the open page, a note's or a calendar's. */
export function stickerOf(page: Page, title: string): Locator {
  return page.getByRole("button", { name: `Task: ${title}` });
}

/** The layer of the item `title`, opened in front of the view by its row or its sticker. */
export function itemLayer(page: Page, title: string): Locator {
  return page.getByRole("dialog", { name: title, exact: true });
}

/** The details of the item `title` opened from its layer, on a sheet. */
export function detailsOf(page: Page, title: string): Locator {
  return page.getByRole("dialog", { name: new RegExp(`^(Task|Event): ${escaped(title)}$`) });
}

/** The details of the task open on a sheet, whatever its title. */
export function taskDetails(page: Page): Locator {
  return page.getByRole("dialog", { name: /^Task: / });
}

/** Picks `date`, as in 2026-12-15, on the month in the task's details open on a sheet, and
 *  `time`, as in 19:00, under it if given. Save saves them. */
export async function pickTaskWhen(page: Page, date: string, time?: string) {
  const details = taskDetails(page);
  await pickOnMonth(page, details, date);
  if (time !== undefined) await details.getByLabel("Time", { exact: true }).fill(time);
}

/** The day `date`, as in 2026-12-15, on the month in the task's details open on a sheet, which
 *  is checked while it's the day picked. */
export function taskDay(page: Page, date: string): Promise<Locator> {
  return dayOnMonth(page, taskDetails(page), date);
}

/** Expects `date`, as in 2026-12-15, to be the day picked on the month in the task's details
 *  open on a sheet. */
export async function expectTaskDay(page: Page, date: string) {
  await expect(await taskDay(page, date)).toBeChecked();
}

/** Chooses `way` from the Repeat list under the month in the task's details open on a sheet,
 *  such as "Every week on Tuesday" or "Never", which goes back to the month, or "Custom…", which
 *  opens every way a task can repeat. */
export async function chooseRepeat(page: Page, way: string | RegExp) {
  const details = taskDetails(page);
  await details.getByRole("button", { name: /^Repeat: / }).click();
  await details
    .getByRole("radiogroup", { name: "Repeat", exact: true })
    .getByRole("radio", { name: way, exact: true })
    .click();
}

/** Goes back to the month from Custom, in the task's details open on a sheet. */
export async function backFromCustom(page: Page) {
  const details = taskDetails(page);
  await details.getByRole("button", { name: "Back to Repeat" }).click();
  await details.getByRole("button", { name: "Back to the month" }).click();
  await expect(details.getByRole("button", { name: /: show the year$/ })).toBeVisible();
}

/** Opens the details of the item `title`, open in front of the view, on a sheet: its fields, and
 *  ways to tick, nest, move, turn and delete it. */
export async function openDetails(page: Page, title: string) {
  await itemLayer(page, title)
    .getByRole("button", { name: `${title}, ` })
    .click();
  await expect(detailsOf(page, title)).toBeVisible();
}

/** Opens the task `title` from its row in the open view's lists, and its details. */
export async function openTaskDetails(page: Page, title: string) {
  await openFromList(page, title);
  await openDetails(page, title);
}

/** Closes the details of the item `title`, back to its page, if they're open. */
export async function closeDetails(page: Page, title: string) {
  const details = detailsOf(page, title);
  if (!(await details.isVisible())) return;
  await details.getByRole("button", { name: "Close", exact: true }).click();
  await expect(details).toBeHidden();
}

/** Closes the item `title` open in front of the view, and its details if they're open, back to
 *  what's under it. */
export async function closeItem(page: Page, title: string) {
  await closeDetails(page, title);
  await page.getByRole("button", { name: `Close ${title}`, exact: true }).click();
  await itemGone(page, title);
}

/** Adds a task on the day `days` from today, at `time` such as "10:00" or else all day, and gives
 *  its title. */
export async function addTaskOnDay(page: Page, days: number, time = ""): Promise<string> {
  const title = await addTask(page);
  await openTaskDetails(page, title);
  const [year = 0, month = 1, day = 1] = (await todayInBrowser(page)).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
  await pickTaskWhen(page, date, time || undefined);
  await page.getByRole("button", { name: "Save" }).click();
  await closeItem(page, title);
  await saved(page);
  return title;
}

/** Waits until the item `title` has gone from in front of the view, once it's closed, deleted or
 *  moved, so that the view under it is uncovered. */
export async function itemGone(page: Page, title: string) {
  const layer = page.getByRole("dialog", { name: title, exact: true, includeHidden: true });
  await expect(layer).toHaveCount(0);
}

/** The items the address names as open in front of the view, bottom to top. The app writes them
 *  once the page is still, so a layer just closed stays named a moment after it's gone. */
export function openInAddress(page: Page): string[] {
  return new URL(page.url()).searchParams.getAll("open");
}

/** Waits until the address names no item open, so that a reload opens none again. */
export async function noneOpenInAddress(page: Page) {
  await expect.poll(() => openInAddress(page)).toEqual([]);
}

/** The line of the document of the item `title`, open in front of the view, that holds `words`,
 *  such as a task under it, once it does. */
export async function documentLine(page: Page, title: string, words: string): Promise<Locator> {
  const lines = itemLayer(page, title).getByRole("textbox");
  const at = () =>
    lines.evaluateAll(
      (fields, held) => fields.findIndex((field) => (field as HTMLTextAreaElement).value === held),
      words,
    );
  await expect.poll(at).toBeGreaterThan(-1);
  return lines.nth(await at());
}

/** Waits until no line of the document of the item `title`, open in front of the view, holds
 *  `words`. */
export async function noDocumentLine(page: Page, title: string, words: string) {
  const lines = itemLayer(page, title).getByRole("textbox");
  const held = () =>
    lines.evaluateAll(
      (fields, sought) => fields.some((field) => (field as HTMLTextAreaElement).value === sought),
      words,
    );
  await expect.poll(held).toBe(false);
}

/** Adds a task titled `title` under the task `parent`, open in front of the view, from its
 *  details, and leaves its document in front with the new task's line in it. */
export async function addUnderOpenTask(page: Page, parent: string, title: string) {
  await openDetails(page, parent);
  const details = detailsOf(page, parent);
  await details.getByLabel("New task under it").fill(title);
  await details.getByRole("button", { name: "Add under it" }).click();
  await closeDetails(page, parent);
  await expect(await documentLine(page, parent, title)).toBeVisible();
}

/** Opens the task `title` from its line in the document of `parent`, open in front of the view, as
 *  ⌘Return does there. */
export async function openFromDocument(page: Page, parent: string, title: string) {
  await clickWords(await documentLine(page, parent, title));
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(itemLayer(page, title)).toBeVisible();
}

/** Asks which space the item `title`, open in front of the view, can move to, from its head, and
 *  returns the sheet that asks. */
export async function askWhereToMove(page: Page, title: string): Promise<Locator> {
  await itemLayer(page, title).getByRole("button", { name: /^In / }).click();
  const sheet = page.getByRole("dialog", { name: `Move “${title}”` });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Moves the item `title`, open in front of the view, to the space `space`, from its head. */
export async function moveItem(page: Page, title: string, space: string) {
  const sheet = await askWhereToMove(page, title);
  await sheet.getByRole("button", { name: `Move to ${space}`, exact: true }).click();
  await expect(itemLayer(page, title).getByRole("button", { name: `In ${space}` })).toBeVisible();
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Where something is on the screen. */
export async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("It isn't shown");
  return box;
}

/** Waits until what `locator` finds lies still, such as an item's layer once it has grown into its
 *  place or a sticker once it has landed. */
export async function lyingStill(locator: Locator) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await boxOf(locator));
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
}

/** Hovers the typed line `line`, holding `words`, and expects its + and grip whole on the screen,
 *  inside `paper` when it's given, and before the line, and the menu its grip opens whole too. */
export async function expectHandleWhole(page: Page, line: Locator, words: string, paper?: Locator) {
  const add = page.getByRole("button", { name: `Add a line below ${words}`, exact: true });
  const grip = page.getByRole("button", { name: `Move ${words}, or open its menu`, exact: true });
  const menu = page.getByRole("menu", { name: "This line", exact: true });
  await page.mouse.move(0, 0);
  await line.hover();
  await expect(add).toBeInViewport({ ratio: 1 });
  await expect(grip).toBeInViewport({ ratio: 1 });
  const [plus, held, text] = await Promise.all([boxOf(add), boxOf(grip), boxOf(line)]);
  if (paper) expect(plus.x).toBeGreaterThanOrEqual((await boxOf(paper)).x - 0.5);
  expect(plus.x + plus.width).toBeLessThanOrEqual(held.x + 0.5);
  expect(held.x + held.width).toBeLessThanOrEqual(text.x + 0.5);

  await grip.click();
  await lyingStill(menu);
  await expect(menu).toBeInViewport({ ratio: 1 });
  await grip.click();
  await expect(menu).toBeHidden();
}

/** Drags a sticker by this many screen pixels, from its centre as it is just before the drag, and
 *  returns where it was then. */
export async function drag(page: Page, sticker: Locator, by: { x: number; y: number }) {
  const box = await boxOf(sticker);
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + by.x, start.y + by.y, { steps: 8 });
  await page.mouse.up();
  return box;
}

/** Today's date in the browser's own time zone, as the app works it out. */
export function todayInBrowser(page: Page): Promise<string> {
  return page.evaluate(() => {
    const now = new Date();
    const two = (value: number) => String(value).padStart(2, "0");
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  });
}

/** The day `days` from today in the browser's own time zone, as a date and as a list's rows say
 *  it, such as "Fri 4 Dec". */
export function dayInBrowser(page: Page, days: number): Promise<{ date: string; said: string }> {
  return page.evaluate((offset) => {
    const now = new Date();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const two = (value: number) => String(value).padStart(2, "0");
    const format = { weekday: "short", day: "numeric", month: "short" } as const;
    return {
      date: `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`,
      said: new Intl.DateTimeFormat(undefined, format).format(day),
    };
  }, days);
}

/** Adds a task titled `title` to the open space, dated `date` and at `time` if given, and returns
 *  its title once it's saved, with the list back in front. */
export async function addDatedTask(
  page: Page,
  date: string,
  { title = `Renew the car tax ${Date.now()}`, time = "" } = {},
): Promise<string> {
  await addTask(page, title);
  await openTaskDetails(page, title);
  await pickTaskWhen(page, date, time || undefined);
  await page.getByRole("button", { name: "Save" }).click();
  await closeItem(page, title);
  await saved(page);
  return title;
}
