import { expect, type Locator, type Page } from "@playwright/test";

type Kind = "Task" | "Note" | "Event";

/** The capture's sheet, open over the view. */
export function captureSheet(page: Page): Locator {
  return page.getByRole("dialog", { name: "Capture" });
}

/** The capture's line, which is only ever the title of what it adds. */
export function captureField(page: Page): Locator {
  return captureSheet(page).getByRole("textbox", { name: "Title" });
}

/** The capture button, in a corner of every view, pressed while the capture is open. */
export function captureButton(page: Page, expanded?: boolean): Locator {
  return page.getByRole("button", { name: "Capture", exact: true, expanded });
}

/** The send button at the end of the capture's line, which adds what it holds. */
export function sendButton(page: Page): Locator {
  return captureSheet(page).getByRole("button", { name: "Add", exact: true });
}

/** Opens the capture from the view in front, on Task, with its line focused. */
export async function openCapture(page: Page) {
  await captureButton(page, false).click();
  await expect(captureButton(page, true)).toBeVisible();
  await expect(captureField(page)).toBeFocused();
  await expect(kindButton(page, "Task")).toBeVisible();
}

/** Closes the capture with Escape, from its line, while nothing under it is open: Escape closes
 *  that first, such as an event's days and times. */
export async function closeCapture(page: Page) {
  await captureField(page).press("Escape");
  await expect(captureSheet(page)).toBeHidden();
}

/** Waits until the closed capture's sheet has left the page, and its line with it. */
export async function captureGone(page: Page) {
  await expect(page.getByRole("dialog", { name: "Capture", includeHidden: true })).toHaveCount(0);
}

/** The kind at the start of the capture's line, which says what it makes and lifts the kinds out
 *  of it. */
export function kindButton(page: Page, kind?: Kind): Locator {
  return captureSheet(page).getByRole("button", { name: kind ? `Kind: ${kind}` : /^Kind: / });
}

/** A kind, among those lifted out of the kind at the capture line's start. */
export function kindChoice(page: Page, kind: Kind): Locator {
  return captureSheet(page)
    .getByRole("radiogroup", { name: "Kind" })
    .getByRole("radio", { name: kind, exact: true });
}

/** Chooses what the capture makes on its line, from the kinds lifted out of its line's start. */
export async function chooseKind(page: Page, kind: Exclude<Kind, "Note">) {
  await kindButton(page).click();
  await kindChoice(page, kind).click();
  await expect(kindButton(page, kind)).toBeVisible();
}

/** Opens a note from the capture, titled with what its line holds: picking Note from the kinds
 *  lifted out of the line's start grows the note's page out of the sheet, over the view. */
export async function openNoteFromCapture(page: Page) {
  await kindButton(page).click();
  await kindChoice(page, "Note").click();
  await expect(captureSheet(page)).toBeHidden();
}

/** The chip that says where the capture goes, and opens the spaces. */
export function spaceChip(page: Page, space?: string): Locator {
  return captureSheet(page).getByRole("button", {
    name: space ? `Where it goes: ${space}` : /^Where it goes: /,
  });
}

/** The chip that says when what the capture adds is, and opens its day and time. */
export function whenChip(page: Page): Locator {
  return captureSheet(page).getByRole("button", { name: /^When: / });
}

/** Puts the capture in `space`, from the spaces its chip opens, once the chip shows: from the
 *  start for an event or a space the view gives, else once something is written. */
export async function pickSpace(page: Page, space: string) {
  await spaceChip(page).click();
  await captureSheet(page)
    .getByRole("radiogroup", { name: "Where it goes" })
    .getByRole("radio", { name: space, exact: true })
    .click();
  await expect(spaceChip(page, space)).toBeVisible();
}

/** Opens the capture on Event, from the view in front, with its month and times open, and gives
 *  its sheet. */
export async function captureEvent(page: Page): Promise<Locator> {
  await openCapture(page);
  await chooseKind(page, "Event");
  await whenChip(page).click();
  await expect(captureSheet(page).getByRole("checkbox", { name: "All day" })).toBeVisible();
  return captureSheet(page);
}

/** The day named `day` on the month the when chip opened, as the app describes it, such as
 *  "Tuesday, December 15, 2026". */
export function pickedDay(page: Page, day: string): Locator {
  return captureSheet(page).getByRole("radio", { name: new RegExp(`^${escaped(day)}`) });
}

/** Picks `date`, as in 2026-12-15, on the month the when chip opens, opening it when it's closed
 *  and going out to the year and into the date's month when another month is shown. */
export async function pickDay(page: Page, date: string) {
  const sheet = captureSheet(page);
  const { day, month, year } = await page.evaluate((date) => {
    const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
    const at = new Date(year, month - 1, day);
    const says = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(undefined, options).format(at);
    return {
      day: says({ weekday: "long", day: "numeric", month: "long", year: "numeric" }),
      month: says({ month: "long", year: "numeric" }),
      year,
    };
  }, date);
  if ((await whenChip(page).getAttribute("aria-expanded")) !== "true") {
    await whenChip(page).click();
  }
  const toYear = sheet.getByRole("button", { name: /: show the year$/ });
  await expect(toYear.or(sheet.getByRole("heading", { name: /^\d{4}$/ }))).toBeVisible();
  const days = sheet.getByRole("radiogroup", { name: month, exact: true });
  if (!(await days.isVisible())) {
    if (await toYear.isVisible()) await toYear.click();
    const shown = Number(await sheet.getByRole("heading", { name: /^\d{4}$/ }).textContent());
    const way = Math.sign(year - shown);
    for (let at = shown; at !== year; at += way) {
      await sheet.getByRole("button", { name: way > 0 ? "Next year" : "Previous year" }).click();
      await expect(sheet.getByRole("heading", { name: String(at + way) })).toBeVisible();
    }
    await sheet.getByRole("button", { name: new RegExp(`^${escaped(month)}`) }).click();
    await expect(days).toBeVisible();
  }
  await pickedDay(page, day).click();
  await expect(pickedDay(page, day)).toBeChecked();
}

/** Adds what the capture holds, titled `title`, and waits for the line under it to say it went
 *  to `space`, or anywhere. */
export async function sendCapture(page: Page, title: string, space?: string) {
  await sendButton(page).click();
  const said = `“${escaped(title)}” is in ${space ? `${escaped(space)}$` : ""}`;
  await expect(captureSheet(page).getByRole("status")).toHaveText(new RegExp(`^${said}`));
}

/** Adds the event the capture holds, titled `title`, and closes the capture. */
export async function addCapturedEvent(page: Page, title: string) {
  await sendCapture(page, title);
  await closeCapture(page);
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
