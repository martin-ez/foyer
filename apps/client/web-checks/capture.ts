import { expect, type Locator, type Page } from "@playwright/test";

/** The capture's sheet, open over the view. */
export function captureSheet(page: Page): Locator {
  return page.getByRole("dialog", { name: "Capture" });
}

/** The capture's line, which names what it adds, and an event's title once it adds an event. */
export function captureField(page: Page): Locator {
  return captureSheet(page).getByRole("textbox", { name: "Title" });
}

/** The capture button, in a corner of every view, pressed while the capture is open. */
export function captureButton(page: Page, expanded?: boolean): Locator {
  return page.getByRole("button", { name: "Capture", exact: true, expanded });
}

/** Opens the capture from the view in front, on Task, with its line focused. */
export async function openCapture(page: Page) {
  await captureButton(page, false).click();
  await expect(captureButton(page, true)).toBeVisible();
  await expect(captureField(page)).toBeFocused();
  await expect(kindChoice(page, "Task")).toBeChecked();
}

/** Closes the capture with its Close button. */
export async function closeCapture(page: Page) {
  await captureSheet(page).getByRole("button", { name: "Close" }).click();
  await expect(captureSheet(page)).toBeHidden();
}

/** The choice of what the capture makes. */
export function kindChoice(page: Page, kind: "Task" | "Note" | "Event"): Locator {
  return captureSheet(page).getByRole("radio", { name: kind, exact: true });
}

/** Chooses what the capture makes. */
export async function chooseKind(page: Page, kind: "Task" | "Note" | "Event") {
  await kindChoice(page, kind).click();
  await expect(kindChoice(page, kind)).toBeChecked();
}

/** Opens the capture on Event, from the view in front, where a new event's fields are, and gives
 *  its sheet. */
export async function captureEvent(page: Page): Promise<Locator> {
  await openCapture(page);
  await chooseKind(page, "Event");
  return captureSheet(page);
}

/** Adds the event the capture holds, titled `title`, and closes the capture. */
export async function addCapturedEvent(page: Page, title: string) {
  const sheet = captureSheet(page);
  await sheet.getByRole("button", { name: "Add event" }).click();
  await expect(sheet.getByRole("status")).toHaveText(new RegExp(`^Added “${escaped(title)}” to `));
  await closeCapture(page);
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
