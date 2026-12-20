import { expect, type Locator, type Page, test, type WebSocketRoute } from "@playwright/test";
import { oneViewport } from "./browser";
import {
  capturedEventDay,
  describeTimeInBrowser,
  describeWeekday,
  layPaper,
  openDayFromToday,
  openToday,
  openWeek,
  restingBoxOf,
  show,
  stickWith,
  tapInDay,
} from "./calendar-pages";
import {
  captureButton,
  captureField,
  captureSheet,
  chooseKind,
  closeCapture,
  kindButton,
  openCapture,
  openNoteFromCapture,
  pickDay,
  pickedDay,
  pickSpace,
  sendButton,
  spaceChip,
  whenChip,
} from "./capture";
import { connectAtFakeGoogle } from "./google-calendar";
import { closeAllCards, fingerOn, onPhone, openCard, showAllCards } from "./moving";
import {
  chooseFromNoteMenu,
  doubleTapThePaper,
  freshPage,
  notebookInCorner,
  notePage,
  openNotebookOf,
} from "./notes";
import { describeDayInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { notSavedYet, offline, saved, upToDate } from "./sync-status";
import {
  boxOf,
  bundleBuildTimeout,
  createSpaceOfItsOwn,
  dayInBrowser,
  documentLine,
  itemGone,
  itemLayer,
  openFromList,
  openSpace,
  openSpaceOfItsOwn,
  taskLine,
  taskRow,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

async function open(page: Page, email?: string) {
  await signIn(page, email);
  await upToDate(page);
}

function status(page: Page) {
  return captureSheet(page).getByRole("status");
}

async function capture(page: Page, title: string, space = "Inbox") {
  const field = captureField(page);
  await field.fill(title);
  await field.press("Enter");
  await expect(status(page)).toHaveText(`“${title}” is in ${space}`);
  await expect(field).toHaveValue("");
}

function nextHourInBrowser(page: Page): Promise<string> {
  return page.evaluate(() => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
    return `${String(next.getHours()).padStart(2, "0")}:00`;
  });
}

function chipDayInBrowser(page: Page, days: number): Promise<string> {
  return page.evaluate((ahead) => {
    const now = new Date();
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
    if (date.getMonth() !== now.getMonth()) {
      const format = { weekday: "short", day: "numeric", month: "short" } as const;
      return new Intl.DateTimeFormat(undefined, format).format(date);
    }
    const parts = new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      day: "numeric",
    }).formatToParts(date);
    const part = (type: string) => parts.find((found) => found.type === type)?.value;
    return `${part("weekday")} ${part("day")}`;
  }, days);
}

function monthsInBrowser(page: Page) {
  return page.evaluate(() => {
    const now = new Date();
    const says = (date: Date) =>
      new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(date);
    return {
      thisMonth: says(now),
      nextMonth: says(new Date(now.getFullYear(), now.getMonth() + 1, 1)),
      thisYear: String(now.getFullYear()),
      nextYear: String(now.getFullYear() + 1),
    };
  });
}

async function dragAcross(page: Page, target: Locator, share: number, pause = 0) {
  const box = await restingBoxOf(page, target);
  const y = box.y + box.height / 2;
  const from = box.x + box.width * (share < 0 ? 0.8 : 0.2);
  await page.mouse.move(from, y);
  await page.mouse.down();
  for (let step = 1; step <= 20; step += 1) {
    await page.mouse.move(from + (box.width * share * step) / 20, y);
    if (pause > 0) await page.waitForTimeout(pause);
  }
  await page.mouse.up();
}

async function pinchIn(page: Page, target: Locator) {
  const box = await restingBoxOf(page, target);
  const touch = await page.context().newCDPSession(page);
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const fingers = (apart: number) => [
    { x: middle.x - apart, y: middle.y, id: 1 },
    { x: middle.x + apart, y: middle.y, id: 2 },
  ];
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(80) });
  for (let apart = 70; apart >= 20; apart -= 10) {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: fingers(apart),
    });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

async function sameMemberOnAnotherDevice(page: Page): Promise<Page> {
  const other = await page.context().newPage();
  await open(other);
  return other;
}

async function paste(page: Page, text: string) {
  await captureField(page).evaluate((input, pasted) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", pasted);
    input.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
    );
  }, text);
}

async function openInboxList(page: Page) {
  await openCard(page, "Inbox");
  return page.getByRole("list", { name: "Inbox" });
}

async function openShortcuts(page: Page) {
  await showAllCards(page);
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("button", { name: "Shortcuts" }).click();
}

async function makeKey(page: Page) {
  await page.getByRole("button", { name: /^(Make|Replace) key$/ }).click();
  await expect(page.getByText(/, and never used\.$/)).toBeVisible();
  return (await page.getByLabel("Capture key").textContent()) ?? "";
}

test("starts with the kind, the line and the send button, and shows the chips from the first letter", async ({
  page,
}, testInfo) => {
  await open(page);
  await openCard(page, "Inbox");
  await openCapture(page);
  await expect(captureField(page)).toHaveAttribute("placeholder", "Capture a task");
  await expect(sendButton(page)).toBeDisabled();
  await expect(spaceChip(page)).toHaveCount(0);
  await expect(whenChip(page)).toHaveCount(0);
  await expect(captureSheet(page).getByRole("button", { name: "Details" })).toHaveCount(0);
  await saveScreenshot(page, testInfo, "capture-empty");

  await captureField(page).pressSequentially("B");

  await expect(spaceChip(page, "Inbox")).toBeVisible();
  await expect(whenChip(page)).toHaveAccessibleName("When: no date");
  await expect(captureSheet(page).getByRole("button", { name: "Details" })).toBeVisible();
  await expect(sendButton(page)).toBeEnabled();
  await captureField(page).pressSequentially("ins out");
  await saveScreenshot(page, testInfo, "capture-typing");
});

test("starts the capture from the view in front: a space, the Calendar's day, or else the Inbox", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  const inSpace = `Captured in a space ${Date.now()}`;
  await openCapture(page);
  await expect(spaceChip(page, space)).toBeVisible();
  await expect(whenChip(page)).toHaveCount(0);
  await capture(page, inSpace, space);
  await saveScreenshot(page, testInfo, "capture-space");
  await closeCapture(page);
  await expect(taskRow(page, inSpace)).toBeVisible();

  await openToday(page);
  const onTodayTitle = `Captured on today ${Date.now()}`;
  await openCapture(page);
  await expect(whenChip(page)).toHaveAccessibleName(`When: ${await chipDayInBrowser(page, 0)}`);
  await expect(spaceChip(page)).toHaveCount(0);
  await capture(page, onTodayTitle);
  await saveScreenshot(page, testInfo, "capture");
  await closeCapture(page);
  await expect(taskRow(page, onTodayTitle)).toBeVisible();

  await page.getByRole("button", { name: "Next day" }).click();
  const onTomorrow = `Captured on tomorrow ${Date.now()}`;
  await openCapture(page);
  await expect(whenChip(page)).toHaveAccessibleName(`When: ${await chipDayInBrowser(page, 1)}`);
  await capture(page, onTomorrow);
  await closeCapture(page);
  await expect(taskRow(page, onTomorrow)).toBeVisible();

  await show(page, "Week");
  const onWeek = `Captured on a week ${Date.now()}`;
  const firstNotPast = await page.evaluate(() => (new Date().getDay() === 0 ? 1 : 0));
  await openCapture(page);
  await expect(whenChip(page)).toHaveAccessibleName(
    `When: ${await chipDayInBrowser(page, firstNotPast)}`,
  );
  await capture(page, onWeek);
  await closeCapture(page);
  await show(page, "Month");
  await openCapture(page);
  await expect(whenChip(page)).toHaveAccessibleName(`When: ${await chipDayInBrowser(page, 1)}`);
  await closeCapture(page);
  await saved(page);

  const other = await sameMemberOnAnotherDevice(page);
  for (const device of [page, other]) {
    const list = await openInboxList(device);
    for (const title of [onTodayTitle, onTomorrow, onWeek])
      await expect(list.getByRole("button", { name: title })).toBeVisible();
    await expect(list.getByRole("button", { name: inSpace })).toHaveCount(0);
  }
});

test("changes the kind from the icon at the line's start, keeping what's typed", async ({
  page,
}, testInfo) => {
  await open(page);
  await openCapture(page);
  await captureField(page).fill("Bins out");
  await kindButton(page, "Task").click();
  const kinds = captureSheet(page).getByRole("radiogroup", { name: "Kind" });
  await expect(kinds.getByRole("radio", { name: "Task" })).toBeChecked();
  await saveScreenshot(page, testInfo, "capture-kinds");

  await kinds.getByRole("radio", { name: "Event" }).click();

  await expect(kinds).toBeHidden();
  await expect(kindButton(page, "Event")).toBeVisible();
  await expect(captureField(page)).toHaveValue("Bins out");
  await expect(captureField(page)).toBeFocused();
  await chooseKind(page, "Task");
  await expect(captureField(page)).toHaveValue("Bins out");
});

async function expectNotes(page: Page, count: number) {
  if (onPhone(page)) {
    await expect(notebookInCorner(page)).toHaveAccessibleName(
      count === 0 ? "Notebook, No notes yet" : new RegExp(`^Notebook, ${count} notes? ?`),
    );
    return;
  }
  const notebookBar = page.getByRole("toolbar", { name: "The notebook" });
  await expect(notebookBar.getByText(new RegExp(`^Page \\d+ of ${count + 1}$`))).toBeVisible();
}

async function pullNoteDownByItsBar(page: Page, note: Locator) {
  const bar = await boxOf(note.getByText(/ · /));
  const { height = 0 } = page.viewportSize() ?? {};
  const x = bar.x + 8;
  const pulledWithinTheBar = bar.y + 14;
  await page.mouse.move(x, bar.y + 2);
  await page.mouse.down();
  await page.mouse.move(x, pulledWithinTheBar, { steps: 4 });
  await page.mouse.move(x, height * 0.8, { steps: 12 });
  await page.mouse.up();
}

test("opens a note from the capture as a whole page, titled with what's typed, written on and stuck on as a notebook's page is, and lays it into the notebook of where it's captured", async ({
  page,
}, testInfo) => {
  await open(page);
  const space = await createSpaceOfItsOwn(page);
  await openSpace(page, space);
  await expectNotes(page, 0);
  const title = `Gran's 90th ${Date.now()}`;
  const written = "photo book? lunch at the river place";
  await openCapture(page);
  await captureField(page).fill(title);
  await openNoteFromCapture(page);

  const note = itemLayer(page, `Note: ${title}`);
  await expect(note).toBeVisible();
  await expect(note.getByText(`${space} · `, { exact: false })).toBeVisible();
  await expect(note.getByRole("textbox", { name: "Title" })).toHaveValue(title);
  await expect(notePage(page, title, 1)).toBeVisible();
  await expect(note.getByRole("textbox", { name: "Text" })).toBeFocused();
  await saveScreenshot(page, testInfo, "capture-note-opened");
  await page.keyboard.type(written);
  await expect(note.getByText(`${space} · `, { exact: false })).toBeVisible();
  await expect(note.getByRole("button", { name: "Done", exact: true })).toHaveCount(1);
  await expect(note.getByRole("button", { name: /^(Add text|Stick something here)$/ })).toHaveCount(
    0,
  );
  await saveScreenshot(page, testInfo, "capture-note-written");
  const task = `Book the river place ${Date.now()}`;
  await doubleTapThePaper(page, notePage(page, title, 1), { x: 0.5, y: 0.75 });
  await stickWith(page, task, `New task “${task}”`);
  await expect(note.getByRole("button", { name: `Task: ${task}` })).toBeVisible();
  const renamed = `Gran's 90th party ${Date.now()}`;
  await note.getByRole("textbox", { name: "Title" }).fill(renamed);
  await note.getByRole("button", { name: "Done", exact: true }).click();

  await itemGone(page, `Note: ${renamed}`);
  await saved(page);
  await expectNotes(page, 1);
  await openNotebookOf(page, space);
  if (!onPhone(page)) await page.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(page, renamed, 1)).toBeVisible();
  await expect(page.getByRole("button", { name: written, exact: true })).toBeVisible();
});

test("opens an untitled note from the capture, made only once something is put on it", async ({
  page,
}, testInfo) => {
  await open(page);
  const space = await createSpaceOfItsOwn(page);
  await openSpace(page, space);
  await openCapture(page);
  await openNoteFromCapture(page);

  const fresh = itemLayer(page, "New note");
  await expect(fresh).toBeVisible();
  await expect(fresh.getByRole("textbox", { name: "Title" })).toHaveValue("");
  await expect(freshPage(page)).toBeVisible();
  await saveScreenshot(page, testInfo, "capture-note-untitled");
  await fresh.getByRole("button", { name: "Done", exact: true }).click();
  await itemGone(page, "New note");
  await saved(page);
  await expectNotes(page, 0);

  const title = `Seeds to swap ${Date.now()}`;
  await openCapture(page);
  await openNoteFromCapture(page);
  const field = itemLayer(page, "New note").getByRole("textbox", { name: "Title" });
  await field.click();
  await field.fill(title);
  await field.press("Enter");
  const note = itemLayer(page, `Note: ${title}`);
  await expect(note).toBeVisible();
  await expect(note.getByRole("textbox", { name: "Text" })).toBeFocused();
  await restingBoxOf(page, note.getByRole("textbox", { name: "Text" }));
  await pullNoteDownByItsBar(page, note);
  await itemGone(page, `Note: ${title}`);
  await saved(page);
  await expectNotes(page, 1);
});

test("moves a note opened from the capture to another space from the bar over its page, made yet or not, and leaves it where it is when the bar or its own space is tapped again", async ({
  page,
}, testInfo) => {
  await open(page);
  const from = await createSpaceOfItsOwn(page);
  const to = await createSpaceOfItsOwn(page);
  await openSpace(page, from);

  const where = (note: Locator) =>
    note.getByRole("button", { name: `Where it lives: ${from} · `, exact: false });
  const spacesOf = (note: Locator) => note.getByRole("radiogroup", { name: "Where it lives" });
  const moveTo = async (note: Locator) => {
    await expect(note.getByText(`${from} · `, { exact: false })).toBeVisible();
    await where(note).click();
    const spaces = spacesOf(note);
    await expect(spaces.getByRole("radio", { name: from, exact: true })).toBeChecked();
    await expect(spaces.getByRole("radio", { name: "Inbox", exact: true })).not.toBeChecked();
    await saveScreenshot(page, testInfo, "capture-note-moving");
    await spaces.getByRole("radio", { name: to, exact: true }).click();
    await expect(spaces).toBeHidden();
    await expect(note.getByText(`${to} · `, { exact: false })).toBeVisible();
    await expect(note.getByText(`${from} · `, { exact: false })).toBeHidden();
  };

  await openCapture(page);
  await openNoteFromCapture(page);
  const fresh = itemLayer(page, "New note");
  await expect(fresh).toBeVisible();
  await where(fresh).click();
  await spacesOf(fresh).getByRole("radio", { name: from, exact: true }).click();
  await expect(spacesOf(fresh)).toBeHidden();
  await where(fresh).click();
  await expect(spacesOf(fresh)).toBeVisible();
  await where(fresh).click();
  await expect(spacesOf(fresh)).toBeHidden();
  await expect(fresh.getByText(`${from} · `, { exact: false })).toBeVisible();
  await moveTo(fresh);
  const untitled = `Seeds to swap ${Date.now()}`;
  const field = fresh.getByRole("textbox", { name: "Title" });
  await field.click();
  await field.fill(untitled);
  await field.press("Enter");
  const madeThere = itemLayer(page, `Note: ${untitled}`);
  await expect(madeThere.getByText(`${to} · `, { exact: false })).toBeVisible();
  await madeThere.getByRole("button", { name: "Done", exact: true }).click();
  await itemGone(page, `Note: ${untitled}`);

  const title = `Spare keys ${Date.now()}`;
  await openCapture(page);
  await captureField(page).fill(title);
  await openNoteFromCapture(page);
  const note = itemLayer(page, `Note: ${title}`);
  await expect(note).toBeVisible();
  await saved(page);
  await moveTo(note);
  await saveScreenshot(page, testInfo, "capture-note-moved");
  await note.getByRole("button", { name: "Done", exact: true }).click();
  await itemGone(page, `Note: ${title}`);

  await saved(page);
  await expectNotes(page, 0);
  await openSpace(page, to);
  await expectNotes(page, 2);
});

test("says a note opened from the capture isn't here any more once it's deleted on another device", async ({
  page,
}) => {
  await open(page);
  const space = await createSpaceOfItsOwn(page);
  await openSpace(page, space);
  const title = `Spare keys ${Date.now()}`;
  await openCapture(page);
  await captureField(page).fill(title);
  await openNoteFromCapture(page);
  await expect(itemLayer(page, `Note: ${title}`)).toBeVisible();
  await saved(page);

  const other = await sameMemberOnAnotherDevice(page);
  await openNotebookOf(other, space);
  await other.getByRole("button", { name: "Previous page" }).click();
  await expect(notePage(other, title, 1)).toBeVisible();
  await chooseFromNoteMenu(other, "Delete note");
  await other
    .getByRole("dialog", { name: `Delete “${title}”?` })
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await saved(other);

  const gone = page.getByText("This isn't here any more.");
  await expect(gone).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(gone).toBeHidden();
  await expectNotes(page, 0);
});

test("captures an event, from the next whole hour, on the day the Calendar shows or else today, in the space it's captured from or else the one last picked", async ({
  page,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 120_000);
  await open(page);
  await connectAtFakeGoogle(page, /^Continue as /);
  const space = await createSpaceOfItsOwn(page);
  await openSpace(page, space);
  const sheet = captureSheet(page);
  const dentist = `Dentist ${Date.now()}`;
  await openCapture(page);
  await captureField(page).fill(dentist);
  await chooseKind(page, "Event");

  await expect(captureField(page)).toHaveValue(dentist);
  await expect(spaceChip(page, space)).toBeVisible({ timeout: 30_000 });
  await whenChip(page).click();
  await expect(sheet.getByLabel("Starts at")).toHaveValue(await nextHourInBrowser(page));
  await saveScreenshot(page, testInfo, "capture-event");
  await sendButton(page).click();
  await expect(status(page)).toHaveText(`“${dentist}” is in ${space}`);
  await expect(captureField(page)).toHaveValue("");
  await closeCapture(page);
  const itsDay = await openDayFromToday(page, await capturedEventDay(page));
  await expect(itsDay.getByRole("button", { name: `Event: ${dentist}` })).toBeVisible();

  await openWeek(page, 1);
  const wednesday = await describeWeekday(page, 1, 2);
  await tapInDay(page, wednesday, 4);
  await page.getByRole("checkbox", { name: "New event" }).click();
  await page.getByLabel("Title").fill(`Swimming ${Date.now()}`);
  await page.getByRole("checkbox", { name: "In Personal" }).click();
  await page.getByRole("button", { name: "Add event" }).click();
  await openCapture(page);
  await chooseKind(page, "Event");
  await expect(spaceChip(page, "Personal")).toBeVisible();
  await whenChip(page).click();
  await expect(pickedDay(page, await describeWeekday(page, 1, 0))).toBeChecked();
  await whenChip(page).click();
  await expect(sheet.getByRole("checkbox", { name: "All day" })).toBeHidden();
  await closeCapture(page);

  const aheadPage = await openDayFromToday(page, 3);
  const plumber = `Plumber ${Date.now()}`;
  await openCapture(page);
  await chooseKind(page, "Event");
  await whenChip(page).click();
  await expect(pickedDay(page, await describeDayInBrowser(page, 3))).toBeChecked();
  await expect(sheet.getByLabel("Starts at")).toHaveValue(await nextHourInBrowser(page));
  await captureField(page).fill(plumber);
  await saveScreenshot(page, testInfo, "capture-event-on-another-day");
  await sendButton(page).click();
  await expect(status(page)).toHaveText(`“${plumber}” is in Personal`);
  await whenChip(page).click();
  await expect(pickedDay(page, await describeDayInBrowser(page, 3))).toBeChecked();
  await whenChip(page).click();
  await closeCapture(page);
  await expect(aheadPage.getByRole("button", { name: `Event: ${plumber}` })).toBeVisible();

  const undone = `Undone ${Date.now()}`;
  await openCapture(page);
  await chooseKind(page, "Event");
  await captureField(page).fill(undone);
  await sendButton(page).click();
  await expect(status(page)).toHaveText(`“${undone}” is in Personal`);
  await captureSheet(page).getByRole("button", { name: "Undo" }).click();
  await expect(status(page)).toHaveText("");
  await closeCapture(page);
  await expect(aheadPage.getByRole("button", { name: `Event: ${undone}` })).toHaveCount(0);
});

test("won't capture an event while no space has a Google calendar", { tag: oneViewport }, async ({
  page,
}) => {
  await open(page);
  await openCapture(page);

  await chooseKind(page, "Event");
  await captureField(page).fill("Dentist");

  await expect(
    captureSheet(page).getByText("Events go in spaces with a Google calendar.", { exact: true }),
  ).toBeVisible();
  await expect(sendButton(page)).toBeDisabled();
});

test(
  "picks where the capture goes and when it is, until it opens again",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwn(page);
    const toInbox = `Picked the Inbox ${Date.now()}`;
    await openCapture(page);
    await spaceChip(page, space).click();
    await saveScreenshot(page, testInfo, "capture-spaces");
    await captureSheet(page)
      .getByRole("radiogroup", { name: "Where it goes" })
      .getByRole("radio", { name: "Inbox", exact: true })
      .click();

    await expect(spaceChip(page, "Inbox")).toBeVisible();
    await expect(captureField(page)).toBeFocused();
    await capture(page, toInbox);
    await closeCapture(page);
    await expect(taskRow(page, toInbox)).toHaveCount(0);
    await openCapture(page);
    await expect(spaceChip(page, space)).toBeVisible();
    await closeCapture(page);

    await openToday(page);
    const undated = `Cleared its date ${Date.now()}`;
    await openCapture(page);
    await whenChip(page).click();
    await captureSheet(page).getByRole("button", { name: "Clear" }).click();
    await captureSheet(page).getByLabel("Time", { exact: true }).fill("19:00");
    await expect(whenChip(page)).toHaveAccessibleName(
      `When: ${await chipDayInBrowser(page, 0)} · ${await describeTimeInBrowser(page, 19 * 60)}`,
    );
    await captureSheet(page).getByRole("button", { name: "Clear" }).click();
    await whenChip(page).click();
    await expect(whenChip(page)).toHaveAccessibleName("When: no date");
    await capture(page, undated);
    await closeCapture(page);
    await expect(taskRow(page, undated)).toHaveCount(0);
    await openCapture(page);
    await expect(whenChip(page)).toHaveAccessibleName(`When: ${await chipDayInBrowser(page, 0)}`);
    await closeCapture(page);

    await show(page, "Week");
    const dated = `Dated from its chip ${Date.now()}`;
    const day = await dayInBrowser(page, 2);
    const seven = await describeTimeInBrowser(page, 19 * 60);
    await openCapture(page);
    await captureField(page).fill(dated);
    await pickSpace(page, space);
    await whenChip(page).click();
    await pickDay(page, day.date);
    await captureSheet(page).getByLabel("Time", { exact: true }).fill("19:00");
    await saveScreenshot(page, testInfo, "capture-when");
    await whenChip(page).click();
    await expect(whenChip(page)).toHaveAccessibleName(
      `When: ${await chipDayInBrowser(page, 2)} · ${seven}`,
    );
    await sendButton(page).click();
    await expect(status(page)).toHaveText(`“${dated}” is in ${space}`);
    await closeCapture(page);
    await openDayFromToday(page, 2);
    await expect(taskRow(page, dated)).toBeVisible();

    const list = await openInboxList(page);
    for (const title of [toInbox, undated])
      await expect(list.getByRole("button", { name: title })).toBeVisible();
  },
);

test("turns the month a capture's day is picked from with its arrows or a swipe, goes out to the year by its name or a pinch, comes back with Today, and gives way to the keyboard on a phone", async ({
  page,
}, testInfo) => {
  await open(page);
  await openCapture(page);
  await whenChip(page).click();
  const sheet = captureSheet(page);
  const { thisMonth, nextMonth, thisYear, nextYear } = await monthsInBrowser(page);
  const month = (name: string) => sheet.getByRole("radiogroup", { name, exact: true });
  const shown = sheet.getByRole("radiogroup", { name: /^\S+ \d{4}$/ });
  const today = sheet.getByRole("button", { name: "Today", exact: true });
  await expect(month(thisMonth)).toBeVisible();
  await expect(today).toBeHidden();

  await sheet.getByRole("button", { name: "Next month" }).click();
  await expect(month(nextMonth)).toBeVisible();
  await expect(today).toBeVisible();
  await sheet.getByRole("button", { name: "Previous month" }).click();
  await expect(month(thisMonth)).toBeVisible();
  await dragAcross(page, shown, -0.4);
  await expect(month(nextMonth)).toBeVisible();
  await dragAcross(page, shown, 0.1, 40);
  await restingBoxOf(page, shown);
  await expect(shown).toHaveAccessibleName(nextMonth);
  await today.click();
  await expect(month(thisMonth)).toBeVisible();

  await sheet.getByRole("button", { name: `${thisMonth}: show the year` }).click();
  await expect(sheet.getByRole("heading", { name: thisYear })).toBeVisible();
  await sheet.getByRole("button", { name: "Next year" }).click();
  await expect(sheet.getByRole("heading", { name: nextYear })).toBeVisible();
  await today.click();
  await expect(month(thisMonth)).toBeVisible();
  await pinchIn(page, shown);
  await expect(sheet.getByRole("heading", { name: thisYear })).toBeVisible();
  await sheet.getByRole("button", { name: new RegExp(`^${thisMonth}`) }).click();
  await expect(month(thisMonth)).toBeVisible();

  await captureField(page).click();
  if (testInfo.project.name === "phone") await expect(shown).toBeHidden();
  else await expect(shown).toBeVisible();
  await expect(captureField(page)).toBeFocused();
});

test("repeats a captured task in a way worded from its day, or a way of its own made with Custom", {
  tag: oneViewport,
}, async ({ page }) => {
  await open(page);
  await openToday(page);
  const title = `Bins out ${Date.now()}`;
  const weekday = await page.evaluate(() =>
    new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(new Date()),
  );
  await openCapture(page);
  await captureField(page).fill(title);
  await whenChip(page).click();
  const sheet = captureSheet(page);
  const offers = sheet.getByRole("radiogroup", { name: "Repeat", exact: true });
  await sheet.getByRole("button", { name: "Repeat: Repeat" }).click();
  await expect(offers.getByRole("radio", { name: "Never" })).toBeChecked();
  await offers.getByRole("radio", { name: `Every week on ${weekday}` }).click();

  await expect(sheet.getByRole("button", { name: "Repeat: Weekly" })).toBeVisible();
  await expect(whenChip(page)).toHaveAccessibleName(
    `When: ${await chipDayInBrowser(page, 0)}, Every week on ${weekday}`,
  );
  await sheet.getByRole("button", { name: "Repeat: Weekly" }).click();
  await expect(offers.getByRole("radio", { name: `Every week on ${weekday}` })).toBeChecked();
  await offers.getByRole("radio", { name: "Custom…" }).click();
  await sheet.getByLabel("Repeat every how many weeks").fill("2");
  await sheet.getByRole("button", { name: "Back to Repeat" }).click();
  await expect(offers.getByRole("radio", { name: "Custom…" })).toBeChecked();
  await sheet.getByRole("button", { name: "Back to the month" }).click();
  await expect(sheet.getByRole("button", { name: "Repeat: Every 2 weeks" })).toBeVisible();
  await sendButton(page).click();
  await expect(status(page)).toHaveText(`“${title}” is in Inbox`);
  await closeCapture(page);
  await expect(page.getByRole("listitem").filter({ hasText: title })).toContainText(
    "every 2 weeks",
  );
});

test(
  "adds a task's details from the smaller line under its title, as the first line of its document",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    await open(page);
    const title = `Picture hooks ${Date.now()}`;
    const details = "Two, for the hall";
    await openCapture(page);
    await captureField(page).fill(title);
    const detailsButton = captureSheet(page).getByRole("button", { name: "Details" });
    const detailsLine = captureSheet(page).getByRole("textbox", { name: "Details" });
    await detailsButton.click();
    await expect(detailsLine).toBeVisible();
    await detailsButton.click();
    await expect(detailsLine).toBeHidden();
    await detailsButton.click();
    await expect(detailsLine).toBeFocused();
    await detailsLine.fill(details);
    await saveScreenshot(page, testInfo, "capture-details");
    await detailsLine.press("Enter");

    await expect(status(page)).toHaveText(`“${title}” is in Inbox`);
    await expect(detailsLine).toBeHidden();
    await expect(captureField(page)).toBeFocused();
    await closeCapture(page);
    await openFromList(page, title);
    const lines = itemLayer(page, title).getByRole("textbox");
    await expect(lines.first()).toHaveAccessibleName("Text");
    await expect(lines.first()).toHaveValue(details);
  },
);

test("says where the task went, with Undo, and Open, which waits for tasks under it, then the capture is back", async ({
  page,
}, testInfo) => {
  await open(page);
  const undone = `Undone ${Date.now()}`;
  await openCapture(page);
  await capture(page, undone);
  await saveScreenshot(page, testInfo, "capture-added");

  await captureSheet(page).getByRole("button", { name: "Undo" }).click();

  await expect(status(page)).toHaveText("");
  await expect(captureField(page)).toBeFocused();
  await expect(taskRow(page, undone)).toHaveCount(0);

  const opened = `Opened ${Date.now()}`;
  await capture(page, opened);
  await captureSheet(page).getByRole("button", { name: "Open" }).click();

  await expect(captureSheet(page)).toBeHidden();
  const waiting = itemLayer(page, opened).getByRole("textbox", { name: "Task" });
  await expect(waiting.last()).toBeFocused();
  const step = `Step ${Date.now()}`;
  await page.keyboard.type(step);
  await page.keyboard.press("Enter");
  await expect(await documentLine(page, opened, step)).toBeVisible();
  await expect(waiting).toHaveCount(2);
  await expect(waiting.last()).toHaveValue("");
  await expect(waiting.last()).toBeFocused();
  await saveScreenshot(page, testInfo, "capture-opened");
  await page.getByRole("button", { name: `Close ${opened}`, exact: true }).click();
  await itemGone(page, opened);

  await expect(captureField(page)).toBeFocused();
  await expect(status(page)).toHaveText("");
  const both = `Added and opened ${Date.now()}`;
  await captureField(page).fill(both);
  await captureField(page).press("ControlOrMeta+Enter");
  await expect(itemLayer(page, both).getByRole("textbox", { name: "Task" })).toBeFocused();
  await page.getByRole("button", { name: `Close ${both}`, exact: true }).click();
  await itemGone(page, both);
  const held = `Held ${Date.now()}`;
  await captureField(page).fill(held);
  await captureSheet(page).getByRole("button", { name: "Add", exact: true }).click({ delay: 700 });
  await expect(itemLayer(page, held)).toBeVisible();
  await page.getByRole("button", { name: `Close ${held}`, exact: true }).click();
  await itemGone(page, held);
  await closeCapture(page);
  const list = await openInboxList(page);
  for (const title of [opened, step, both, held]) {
    await expect(list.getByRole("button", { name: title, exact: true })).toBeVisible();
  }
  await expect(list.getByRole("button", { name: undone })).toHaveCount(0);
});

test("captures several tasks in a row without leaving the field", { tag: oneViewport }, async ({
  page,
}) => {
  await open(page);
  await captureButton(page).click();
  const first = `Buy stamps ${Date.now()}`;
  const second = `Post the letter ${Date.now()}`;

  await capture(page, first);
  await page.keyboard.type(second);
  await page.keyboard.press("Enter");

  await expect(captureField(page)).toHaveValue("");
  await closeCapture(page);
  const list = await openInboxList(page);
  for (const title of [first, second]) {
    await expect(list.getByRole("button", { name: title })).toBeVisible();
  }
});

test("says which task it added even when the next is the same", { tag: oneViewport }, async ({
  page,
}) => {
  await open(page);
  await captureButton(page).click();
  const title = `Buy stamps ${Date.now()}`;
  await capture(page, title);

  await captureField(page).pressSequentially(title.slice(0, 3));
  await expect(status(page)).toHaveText("");
  await captureField(page).fill(title);
  await page.keyboard.press("Enter");

  await expect(status(page)).toHaveText(`“${title}” is in Inbox`);
});

test("sends a task to its list in sight, or else counts it into the space chip, and Undo counts it back out", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openCapture(page);
  const landed = `Picture hooks ${Date.now()}`;
  await capture(page, landed, space);

  await expect(taskLine(page, landed)).toBeVisible();
  await expect(spaceChip(page, space)).toHaveAccessibleName(`Where it goes: ${space}`);

  await pickSpace(page, "Inbox");
  const counted = `Book the turkey ${Date.now()}`;
  await capture(page, counted);

  await expect(spaceChip(page, "Inbox")).toHaveAccessibleName("Where it goes: Inbox, 1 added here");
  await expect(spaceChip(page, "Inbox")).toContainText("+1");
  await saveScreenshot(page, testInfo, "capture-counted-in-chip");

  await captureSheet(page).getByRole("button", { name: "Undo" }).click();

  await expect(spaceChip(page, "Inbox")).toHaveAccessibleName("Where it goes: Inbox");
  await closeCapture(page);
  const inbox = await openInboxList(page);
  await expect(inbox.getByRole("button", { name: counted })).toHaveCount(0);
});

test("counts a task into the space chip while the day's page lies over the day's list, on a phone", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone lays the day's page over its list.");
  await open(page);
  await layPaper(page, "Day page");
  await openCapture(page);

  await capture(page, `Seed trays ${Date.now()}`);

  await expect(spaceChip(page, "Inbox")).toHaveAccessibleName("Where it goes: Inbox, 1 added here");
});

test("takes back every task of a paste with one Undo, offering no Open for them", async ({
  page,
}) => {
  await open(page);
  await openCapture(page);
  const stamp = Date.now();
  const lines = [`Milk ${stamp}`, `Eggs ${stamp}`];
  await paste(page, lines.join("\n"));
  await page
    .getByRole("dialog", { name: "Add 2 tasks to Inbox?" })
    .getByRole("button", { name: "Add 2 tasks" })
    .click();
  await expect(status(page)).toHaveText("2 tasks are in Inbox");
  await expect(captureSheet(page).getByRole("button", { name: "Open" })).toBeHidden();

  await captureSheet(page).getByRole("button", { name: "Undo" }).click();

  await expect(status(page)).toHaveText("");
  await closeCapture(page);
  const inbox = await openInboxList(page);
  for (const line of lines) await expect(inbox.getByRole("button", { name: line })).toHaveCount(0);
});

test("asks once before adding several pasted lines as tasks, or keeps them as one line, as Escape does", async ({
  page,
}, testInfo) => {
  await open(page);
  await openCapture(page);
  const stamp = Date.now();
  const lines = [`Milk ${stamp}`, `Eggs ${stamp}`, `Bread ${stamp}`];
  const question = page.getByRole("dialog", { name: "Add 3 tasks to Inbox?" });

  await paste(page, lines.join("\n"));
  await expect(question).toBeVisible();
  await saveScreenshot(page, testInfo, "capture-pasted-lines");
  await question.getByRole("button", { name: "Keep it as one" }).click();

  await expect(question).toBeHidden();
  await expect(captureField(page)).toHaveValue(lines.join(" "));

  await captureField(page).fill("");
  await paste(page, lines.join("\n"));
  await expect(question).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(question).toBeHidden();
  await expect(captureField(page)).toHaveValue(lines.join(" "));
  await expect(captureSheet(page)).toBeVisible();

  await captureField(page).fill("");
  await paste(page, `${lines.join("\n")}\n`);
  await question.getByRole("button", { name: "Add 3 tasks" }).click();

  await expect(status(page)).toHaveText("3 tasks are in Inbox");
  await expect(captureField(page)).toHaveValue("");
  await closeCapture(page);
  const inbox = await openInboxList(page);
  for (const line of lines) await expect(inbox.getByRole("button", { name: line })).toBeVisible();
});

test("won't capture a blank title", { tag: oneViewport }, async ({ page }) => {
  await open(page);
  await captureButton(page).click();

  await captureField(page).fill("   ");
  await captureField(page).press("Enter");

  await expect(sendButton(page)).toBeDisabled();
  await expect(status(page)).toHaveText("");
});

test(
  "makes a capture key that a Shortcut captures with, then replaces and removes it",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    await open(page);
    await openShortcuts(page);

    const key = await makeKey(page);
    const address = (await page.getByLabel("Capture address").textContent()) ?? "";
    await expect(
      page.getByText(/^Your capture key was made on .+, and never used\.$/),
    ).toBeVisible();
    await saveScreenshot(page, testInfo, "capture-key");
    await closeAllCards(page);

    const title = `Captured from a Shortcut ${Date.now()}`;
    const sent = await page.request.post(address, {
      headers: { Authorization: `Bearer ${key}` },
      data: { title },
    });
    expect(sent.status()).toBe(200);
    expect(await sent.json()).toEqual({});
    const list = await openInboxList(page);
    await expect(list.getByRole("button", { name: title })).toBeVisible();

    const blank = await page.request.post(address, {
      headers: { Authorization: `Bearer ${key}` },
      data: { title: " " },
    });
    expect(blank.status()).toBe(400);
    expect(await blank.json()).toMatchObject({ message: "A title can't be blank." });

    await openShortcuts(page);
    await expect(page.getByText(/, and last used on /)).toBeVisible();
    await page.getByRole("button", { name: "Replace key" }).click();
    await expect(page.getByLabel("Capture key")).not.toHaveText(key);
    const withOldKey = await page.request.post(address, {
      headers: { Authorization: `Bearer ${key}` },
      data: { title },
    });
    expect(withOldKey.status()).toBe(401);

    const newKey = (await page.getByLabel("Capture key").textContent()) ?? "";
    await page.getByRole("button", { name: "Remove key" }).click();
    await expect(page.getByText("You have no capture key.")).toBeVisible();
    await expect(page.getByLabel("Capture key")).toBeHidden();
    const withRemovedKey = await page.request.post(address, {
      headers: { Authorization: `Bearer ${newKey}` },
      data: { title },
    });
    expect(withRemovedKey.status()).toBe(401);
  },
);

test("adds a task with the send button", async ({ page }) => {
  await open(page);
  await captureButton(page).click();
  const title = `Call the plumber ${Date.now()}`;

  await captureField(page).fill(title);
  await sendButton(page).click();

  await expect(status(page)).toHaveText(`“${title}” is in Inbox`);
  await closeCapture(page);
  const list = await openInboxList(page);
  await expect(list.getByRole("button", { name: title })).toBeVisible();
});

test("closes the capture when the view beside it is tapped, or with Escape from its line or a chip, which closes an open panel first", async ({
  page,
}) => {
  await open(page);

  await captureButton(page, false).click();
  await expect(captureField(page)).toBeFocused();
  const width = page.viewportSize()?.width ?? 0;
  await page.mouse.click(width / 2, 200);
  await expect(captureSheet(page)).toBeHidden();
  await expect(captureButton(page, false)).toBeVisible();

  await captureButton(page, false).click();
  await expect(captureField(page)).toBeFocused();
  await captureField(page).press("Escape");
  await expect(captureSheet(page)).toBeHidden();
  await expect(captureButton(page, false)).toBeVisible();

  await captureButton(page, false).click();
  await captureField(page).pressSequentially("Water the plants");
  await whenChip(page).click();
  await expect(whenChip(page)).toBeFocused();
  await expect(whenChip(page)).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(whenChip(page)).toHaveAttribute("aria-expanded", "false");
  await expect(captureSheet(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(captureSheet(page)).toBeHidden();
});

test("closes the capture when it's pulled down, on a phone", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone's sheets are pulled down.");
  await open(page);

  await captureButton(page, false).click();
  await expect(captureField(page)).toBeFocused();
  const sheet = await restingBoxOf(page, captureSheet(page));
  const grab = { x: sheet.x + sheet.width / 2, y: sheet.y + 4 };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  for (let step = 1; step <= 6; step++) await page.mouse.move(grab.x, grab.y + step * 10);
  await page.mouse.up();

  await expect(captureSheet(page)).toBeHidden();
  await expect(captureButton(page, false)).toBeVisible();
});

test("follows a finger pulling the capture down from where it touched, and brings the capture back when let go before a quarter of its height, on a phone", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone's sheets are pulled down.");
  await open(page);

  await captureButton(page, false).click();
  await expect(captureField(page)).toBeFocused();
  const sheet = await restingBoxOf(page, captureSheet(page));
  const field = await boxOf(captureField(page));
  const grab = { x: sheet.x + sheet.width / 2, y: sheet.y + 4 };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  for (let step = 1; step <= 4; step++) {
    await page.mouse.move(grab.x, grab.y + step * 5);
    await page.waitForTimeout(30);
  }
  await expect.poll(async () => (await boxOf(captureField(page))).y).toBeCloseTo(field.y + 20, 0);
  await page.waitForTimeout(150);
  await page.mouse.up();

  await expect.poll(async () => (await boxOf(captureField(page))).y).toBeCloseTo(field.y, 0);
  await expect(captureSheet(page)).toBeVisible();
});

test("closes the capture when it's flicked down, however short the pull, on a phone", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone's sheets are pulled down.");
  await open(page);

  await captureButton(page, false).click();
  await expect(captureField(page)).toBeFocused();
  const sheet = await restingBoxOf(page, captureSheet(page));
  const grab = { x: sheet.x + sheet.width / 2, y: sheet.y + 4 };
  const finger = await fingerOn(page);
  await finger.down(grab);
  for (let step = 1; step <= 5; step++) await finger.move({ x: grab.x, y: grab.y + step * 4 }, 4);
  await finger.up(4);

  await expect(captureSheet(page)).toBeHidden();
  await expect(captureButton(page, false)).toBeVisible();
});

test("catches the capture under a finger as it comes back, and closes it when that finger pulls on, on a phone", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone's sheets are pulled down.");
  await open(page);

  await captureButton(page, false).click();
  await expect(captureField(page)).toBeFocused();
  const sheet = await restingBoxOf(page, captureSheet(page));
  const field = await boxOf(captureField(page));
  const grab = { x: sheet.x + sheet.width / 2, y: sheet.y + 4 };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  for (let step = 1; step <= 4; step++) {
    await page.mouse.move(grab.x, grab.y + step * 5);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.mouse.down();
  await page.waitForTimeout(400);
  expect((await boxOf(captureField(page))).y).toBeGreaterThan(field.y + 8);
  for (let step = 1; step <= 6; step++) await page.mouse.move(grab.x, grab.y + 20 + step * 10);
  await page.mouse.up();

  await expect(captureSheet(page)).toBeHidden();
  await expect(captureButton(page, false)).toBeVisible();
});

test("sends a capture made offline once the device connects again", { tag: oneViewport }, async ({
  page,
}) => {
  let online = true;
  let connection: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/sync$/, (socket) => {
    if (!online) return socket.close();
    socket.connectToServer();
    connection = socket;
  });
  await open(page);
  online = false;
  await connection?.close();
  await offline(page);
  await captureButton(page).click();
  const title = `Captured offline ${Date.now()}`;
  await capture(page, title);
  await notSavedYet(page);

  online = true;

  await upToDate(page, 40_000);
  await saved(page);
  const list = await openInboxList(await sameMemberOnAnotherDevice(page));
  await expect(list.getByRole("button", { name: title })).toBeVisible();
});

test("can't capture until the household's spaces arrive", { tag: oneViewport }, async ({
  browser,
}) => {
  const context = await browser.newContext(test.info().project.use);
  const page = await context.newPage();
  await page.routeWebSocket(/\/sync$/, () => {});
  await signIn(page);

  await captureButton(page).click({ timeout: bundleBuildTimeout });
  await captureField(page).fill("Call the plumber");

  await expect(page.getByText("Waiting for the household's spaces…")).toBeVisible();
  await expect(sendButton(page)).toBeDisabled();
  await context.close();
});

test("copies the capture address and a new key", { tag: oneViewport }, async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await openShortcuts(page);
  const key = await makeKey(page);
  const address = (await page.getByLabel("Capture address").textContent()) ?? "";
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

  await page.getByRole("button", { name: "Copy key" }).click();
  await expect.poll(clipboard).toBe(key);
  await page.getByRole("button", { name: "Copy address" }).click();
  await expect.poll(clipboard).toBe(address);

  await page.getByRole("button", { name: "Remove key" }).click();
  await expect(page.getByText("You have no capture key.")).toBeVisible();
});

test("says when it can't check the capture key", { tag: oneViewport }, async ({ page }) => {
  await page.route("**/foyer.capture.v1.CaptureService/GetKey", (route) => route.abort());
  await open(page);

  await openShortcuts(page);

  await expect(page.getByText(/^Couldn't check your capture key: /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Make key" })).toBeDisabled();
});
