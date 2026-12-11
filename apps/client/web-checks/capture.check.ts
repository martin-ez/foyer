import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { oneViewport } from "./browser";
import {
  capturedEventDay,
  describeWeekday,
  openDayFromToday,
  openToday,
  openWeek,
  show,
  tapInDay,
} from "./calendar-pages";
import {
  captureButton,
  captureField,
  captureSheet,
  chooseKind,
  closeCapture,
  openCapture,
} from "./capture";
import { connectAtFakeGoogle } from "./google-calendar";
import { closeAllCards, openCard, showAllCards } from "./moving";
import { notebookLayer, notePage } from "./notes";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { notSavedYet, offline, saved, upToDate } from "./sync-status";
import {
  boxOf,
  bundleBuildTimeout,
  closeItem,
  createSpaceOfItsOwn,
  dayInBrowser,
  openSpace,
  openSpaceOfItsOwn,
  taskRow,
} from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

async function open(page: Page, email?: string) {
  await signIn(page, email);
  await upToDate(page);
}

function addButton(page: Page) {
  return captureSheet(page).getByRole("button", { name: "Add", exact: true });
}

async function capture(page: Page, title: string, to = onToday) {
  const field = captureField(page);
  await field.fill(title);
  await field.press("Enter");
  await expect(captureSheet(page).getByRole("status")).toHaveText(`Added “${title}” to ${to}`);
  await expect(field).toHaveValue("");
}

const onToday = "Inbox, dated today";

function nextHourInBrowser(page: Page): Promise<string> {
  return page.evaluate(() => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
    return `${String(next.getHours()).padStart(2, "0")}:00`;
  });
}

function shortDayInBrowser(page: Page, days: number): Promise<string> {
  return page.evaluate((ahead) => {
    const now = new Date();
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
    const format = { weekday: "short", day: "numeric", month: "short" } as const;
    return new Intl.DateTimeFormat(undefined, format).format(date);
  }, days);
}

async function sameMemberOnAnotherDevice(page: Page): Promise<Page> {
  const other = await page.context().newPage();
  await open(other);
  return other;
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

test("starts the capture from the view in front: a space, the Calendar's day, or else the Inbox", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  const sheet = captureSheet(page);
  const inSpace = `Captured in a space ${Date.now()}`;
  await openCapture(page);
  await expect(sheet.getByText("Goes to", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: `Don't put it in ${space}` })).toBeVisible();
  await capture(page, inSpace, space);
  await saveScreenshot(page, testInfo, "capture-space");
  await closeCapture(page);
  await expect(taskRow(page, inSpace)).toBeVisible();

  await openToday(page);
  const onTodayTitle = `Captured on today ${Date.now()}`;
  await openCapture(page);
  await expect(sheet.getByText("Goes to your Inbox, dated", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Don't date it Today" })).toBeVisible();
  await capture(page, onTodayTitle);
  await saveScreenshot(page, testInfo, "capture");
  await closeCapture(page);
  await expect(taskRow(page, onTodayTitle)).toBeVisible();

  await page.getByRole("button", { name: "Next day" }).click();
  const tomorrow = await shortDayInBrowser(page, 1);
  const onTomorrow = `Captured on tomorrow ${Date.now()}`;
  await openCapture(page);
  await expect(sheet.getByRole("button", { name: `Don't date it ${tomorrow}` })).toBeVisible();
  await capture(page, onTomorrow, `Inbox, dated ${tomorrow}`);
  await closeCapture(page);
  await expect(taskRow(page, onTomorrow)).toBeVisible();

  await show(page, "Week");
  const onWeek = `Captured on a week ${Date.now()}`;
  await openCapture(page);
  await expect(
    sheet.getByText("Goes to your Inbox · Return adds it and clears the line", { exact: true }),
  ).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Don't / })).toHaveCount(0);
  await capture(page, onWeek, "Inbox");
  await closeCapture(page);
  await show(page, "Month");
  await openCapture(page);
  await expect(
    sheet.getByText("Goes to your Inbox · Return adds it and clears the line", { exact: true }),
  ).toBeVisible();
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

test("captures a note, which opens on its first page in the notebook of where it's captured", async ({
  page,
}, testInfo) => {
  await open(page);
  const sheet = captureSheet(page);
  const inInbox = `Garden plans ${Date.now()}`;
  await openCapture(page);
  await chooseKind(page, "Note");
  await expect(captureField(page)).toBeFocused();
  await expect(
    sheet.getByText("Goes to your Inbox · Return opens it to write on", { exact: true }),
  ).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Don't / })).toHaveCount(0);
  await captureField(page).fill(inInbox);
  await saveScreenshot(page, testInfo, "capture-note");
  await captureField(page).press("Enter");

  await expect(sheet).toBeHidden();
  await expect(notebookLayer(page, "Inbox")).toBeVisible();
  await expect(notePage(page, inInbox, 1)).toBeVisible();
  await saveScreenshot(page, testInfo, "capture-note-opened");
  await closeItem(page, "Inbox notebook");
  await expect(captureButton(page, false)).toBeVisible();

  const space = await createSpaceOfItsOwn(page);
  await openSpace(page, space);
  const inSpace = `Seeds to swap ${Date.now()}`;
  await openCapture(page);
  await chooseKind(page, "Note");
  await expect(sheet.getByRole("button", { name: `Don't put it in ${space}` })).toBeVisible();
  await captureField(page).fill(inSpace);
  await addButton(page).click();
  await expect(notebookLayer(page, space)).toBeVisible();
  await expect(notePage(page, inSpace, 1)).toBeVisible();
  await closeItem(page, `${space} notebook`);

  await openCapture(page);
  await chooseKind(page, "Note");
  await expect(addButton(page)).toBeEnabled();
  await captureField(page).press("Enter");
  const notebook = notebookLayer(page, space);
  await expect(notebook).toBeVisible();
  await expect(notebook.getByLabel(/^Note, .+, page 1$/).last()).toBeVisible();
  await expect(notebook.getByText(/^Note, .+\d{4}$/)).toBeVisible();
  await saveScreenshot(page, testInfo, "capture-note-untitled");
  await closeItem(page, `${space} notebook`);
  await saved(page);
});

test("captures an event in its editor, from the next whole hour, on the day the Calendar shows or else today, in the space it's captured from or else the one last picked", async ({
  page,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 120_000);
  await open(page);
  await connectAtFakeGoogle(page, /^Continue as /);
  const space = await createSpaceOfItsOwn(page);
  await openSpace(page, space);
  const sheet = captureSheet(page);
  const title = sheet.getByRole("textbox", { name: "Title" });
  const inSpace = sheet.getByRole("checkbox", { name: `In ${space}` });
  const dentist = `Dentist ${Date.now()}`;
  await openCapture(page);
  await captureField(page).fill(dentist);
  await chooseKind(page, "Event");

  await expect(title).toHaveValue(dentist);
  await expect(inSpace).toBeChecked({ timeout: 30_000 });
  await expect(sheet.getByRole("textbox", { name: "Starts at" })).toHaveValue(
    await nextHourInBrowser(page),
  );
  await saveScreenshot(page, testInfo, "capture-event");
  await sheet.getByRole("button", { name: "Add event" }).click();
  await expect(sheet.getByRole("status")).toHaveText(`Added “${dentist}” to ${space}`);
  await expect(title).toHaveValue("");
  await closeCapture(page);
  const itsDay = await openDayFromToday(page, await capturedEventDay(page));
  await expect(itsDay.getByRole("button", { name: `Event: ${dentist}` })).toBeVisible();

  const haircut = `Haircut ${Date.now()}`;
  await openCapture(page);
  await chooseKind(page, "Event");
  await expect(inSpace).toBeChecked();
  await title.fill(haircut);
  await chooseKind(page, "Task");
  await expect(captureField(page)).toHaveValue(haircut);
  await closeCapture(page);

  await openWeek(page, 1);
  const wednesday = await describeWeekday(page, 1, 2);
  await tapInDay(page, wednesday, 4);
  await page.getByRole("checkbox", { name: "New event" }).click();
  await page.getByLabel("Title").fill(`Swimming ${Date.now()}`);
  await page.getByRole("checkbox", { name: "In Personal" }).click();
  await page.getByRole("button", { name: "Add event" }).click();
  await openCapture(page);
  await chooseKind(page, "Event");
  await expect(sheet.getByRole("checkbox", { name: "In Personal" })).toBeChecked();
  const fromWeek = await dayInBrowser(page, await capturedEventDay(page));
  await expect(sheet.getByLabel("First day")).toHaveValue(fromWeek.date);
  await closeCapture(page);

  const ahead = await dayInBrowser(page, 3);
  const aheadPage = await openDayFromToday(page, 3);
  const plumber = `Plumber ${Date.now()}`;
  await openCapture(page);
  await chooseKind(page, "Event");
  await expect(sheet.getByLabel("First day")).toHaveValue(ahead.date);
  await expect(sheet.getByRole("textbox", { name: "Starts at" })).toHaveValue(
    await nextHourInBrowser(page),
  );
  await title.fill(plumber);
  await saveScreenshot(page, testInfo, "capture-event-on-another-day");
  await sheet.getByRole("button", { name: "Add event" }).click();
  await expect(sheet.getByRole("status")).toHaveText(`Added “${plumber}” to Personal`);
  await expect(sheet.getByLabel("First day")).toHaveValue(ahead.date);
  await closeCapture(page);
  await expect(aheadPage.getByRole("button", { name: `Event: ${plumber}` })).toBeVisible();
});

test("won't capture an event while no space has a Google calendar", { tag: oneViewport }, async ({
  browser,
}) => {
  const context = await browser.newContext(test.info().project.use);
  const page = await context.newPage();
  await page.routeWebSocket(/\/sync$/, () => {});
  await signIn(page);
  await captureButton(page, false).click({ timeout: bundleBuildTimeout });

  await chooseKind(page, "Event");
  await captureSheet(page).getByRole("textbox", { name: "Title" }).fill("Dentist");

  await expect(
    captureSheet(page).getByText("Events go in spaces with a Google calendar.", { exact: true }),
  ).toBeVisible();
  await expect(captureSheet(page).getByRole("button", { name: "Add event" })).toBeDisabled();
  await context.close();
});

test("drops the capture's space or date, until it opens again", { tag: oneViewport }, async ({
  page,
}) => {
  const space = await openSpaceOfItsOwn(page);
  const sheet = captureSheet(page);
  const dropSpace = sheet.getByRole("button", { name: `Don't put it in ${space}` });
  const toInbox = `Dropped its space ${Date.now()}`;
  await openCapture(page);
  await dropSpace.click();

  await expect(dropSpace).toHaveCount(0);
  await expect(captureField(page)).toBeFocused();
  await expect(
    sheet.getByText("Goes to your Inbox · Return adds it and clears the line", { exact: true }),
  ).toBeVisible();
  await capture(page, toInbox, "Inbox");
  await closeCapture(page);
  await expect(taskRow(page, toInbox)).toHaveCount(0);
  await openCapture(page);
  await expect(dropSpace).toBeVisible();
  await closeCapture(page);

  await openToday(page);
  const dropDate = sheet.getByRole("button", { name: "Don't date it Today" });
  const undated = `Dropped its date ${Date.now()}`;
  await openCapture(page);
  await dropDate.click();
  await expect(dropDate).toHaveCount(0);
  await capture(page, undated, "Inbox");
  await closeCapture(page);
  await expect(taskRow(page, undated)).toHaveCount(0);
  await openCapture(page);
  await expect(dropDate).toBeVisible();
  await closeCapture(page);

  const list = await openInboxList(page);
  for (const title of [toInbox, undated])
    await expect(list.getByRole("button", { name: title })).toBeVisible();
});

test("captures several tasks in a row without leaving the field", { tag: oneViewport }, async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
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

test("says which task it added until the next is typed, even when it's the same", {
  tag: oneViewport,
}, async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  const title = `Buy stamps ${Date.now()}`;
  await capture(page, title);
  const status = captureSheet(page).getByRole("status");

  await captureField(page).pressSequentially(title.slice(0, 3));
  await expect(status).toHaveText("");
  await captureField(page).fill(title);
  await page.keyboard.press("Enter");

  await expect(status).toHaveText(`Added “${title}” to ${onToday}`);
});

test("won't capture a blank title", { tag: oneViewport }, async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Capture", exact: true }).click();

  await captureField(page).fill("   ");

  await expect(addButton(page)).toBeDisabled();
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

test("adds a task with the Add button", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  const title = `Call the plumber ${Date.now()}`;

  await captureField(page).fill(title);
  await addButton(page).click();

  await expect(captureSheet(page).getByRole("status")).toHaveText(`Added “${title}” to ${onToday}`);
  await closeCapture(page);
  const list = await openInboxList(page);
  await expect(list.getByRole("button", { name: title })).toBeVisible();
});

test("closes the capture when it's pulled down or the view beside it is tapped, on a phone", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone's sheets are pulled down.");
  await open(page);
  const captureButton = page.getByRole("button", { name: "Capture", exact: true });

  await captureButton.click();
  await expect(captureField(page)).toBeFocused();
  const sheet = await boxOf(captureSheet(page));
  const grab = { x: sheet.x + sheet.width / 2, y: sheet.y + 4 };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  for (let step = 1; step <= 6; step++) await page.mouse.move(grab.x, grab.y + step * 10);
  await page.mouse.up();
  await expect(captureSheet(page)).toBeHidden();

  await captureButton.click();
  await expect(captureField(page)).toBeFocused();
  const width = page.viewportSize()?.width ?? 0;
  await page.mouse.click(width / 2, 100);
  await expect(captureSheet(page)).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Capture", exact: true, expanded: false }),
  ).toBeVisible();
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
  await page.getByRole("button", { name: "Capture", exact: true }).click();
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

  await page.getByRole("button", { name: "Capture", exact: true }).click({
    timeout: bundleBuildTimeout,
  });
  await captureField(page).fill("Call the plumber");

  await expect(page.getByText("Waiting for the household's spaces…")).toBeVisible();
  await expect(addButton(page)).toBeDisabled();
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
