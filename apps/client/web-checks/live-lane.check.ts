import { fromBinary } from "@bufbuild/protobuf";
import { a4Portrait } from "@foyer/shared";
import {
  type DeviceMessage,
  DeviceMessageSchema,
  type HouseholdMessage,
  HouseholdMessageSchema,
} from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { sizes } from "../src/design/tokens";
import { type Camera, type Desk, fittedCamera, pointOnPage } from "../src/page/sheet-camera";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import {
  dayLabel,
  dayPage,
  describeDayOfMonth,
  describeWeekday,
  openDayInMonth,
  openToday,
  openWeek,
  restingBoxOf,
  weekdayDateInBrowser,
} from "./calendar-pages";
import { openCard } from "./moving";
import { expectOnFreshPage, freshPage, openNotebookOf, typeOn } from "./notes";
import { saveScreenshot } from "./screenshot";
import { housemate, member, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import {
  addDatedTask,
  addTask,
  addUnderOpenTask,
  boxOf,
  closeItem,
  createSpace,
  documentLine,
  itemLayer,
  openFromList,
  openSpace,
  openTaskDetails,
  pickTaskWhen,
  stickerOf,
  taskDetails,
  taskLine,
  taskRow,
  todayInBrowser,
} from "./tasks";

const bundleBuildTimeout = 120_000;

type Sent = DeviceMessage["message"];
type Received = HouseholdMessage["message"];

type Member = { page: Page; sent: Sent[]; received: Received[] };

type Point = { x: number; y: number };

type Box = { x: number; y: number; width: number; height: number };

type Sheet = { box: Box; camera: Camera };

const dayNoOtherCheckOpens = { months: 12, dayOfMonth: 15 };

const dayOnlyTheLayersCheckDates = { months: 12, dayOfMonth: 20 };

const dayOnlyCarryingUses = { months: 12, dayOfMonth: 10 };

const weekOnlyCarryingUses = 30;

test("shows who else is on the page and where they point, through the household", async ({
  browser,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  test.skip(
    testInfo.project.name !== "ipad",
    "Checked in one viewport, so that two runs don't share the household's page at once.",
  );
  const baseURL = testInfo.project.use.baseURL;

  const alex = await openAs(browser, baseURL, member);
  const { pageId, name: day } = await openDayNoOtherCheckOpens(alex);
  await expect.poll(() => lastHere(alex)).toEqual({ pageId, members: 0 });

  const sam = await openAs(browser, baseURL, housemate);
  await openDayNoOtherCheckOpens(sam);
  await expectOnAnotherDevice.poll(() => lastHere(alex)).toEqual({ pageId, members: 1 });
  await expect.poll(() => lastHere(sam)).toEqual({ pageId, members: 1 });
  const samsMarker = markerOf(alex.page, housemate);
  const alexsMarker = markerOf(sam.page, member);
  await expectOnAnotherDevice(samsMarker).toBeVisible();
  await expect(alexsMarker).toBeVisible();
  const waiting = await onPage(alex.page, day, await topLeftCorner(samsMarker));
  expect(waiting.x).toBeGreaterThanOrEqual(0);
  expect(waiting.x).toBeLessThan(a4Portrait.width / 2);
  expect(waiting.y).toBeGreaterThanOrEqual(0);
  expect(waiting.y).toBeLessThan(50);

  const stopRecording = await startRecordingPath(alex.page, housemate, day);
  const pointedAt = await pointAtMiddleOfPage(sam.page, day);
  await expect.poll(() => kinds(sam.sent)).toContain("point");
  await expectOnAnotherDevice.poll(() => kinds(alex.received)).toContain("pointed");
  await expectOnAnotherDevice
    .poll(async () => onPage(alex.page, day, await topLeftCorner(samsMarker)))
    .toEqual(nearly(pointedAt));
  const glided = await stopRecording();
  expect(between(glided, waiting, pointedAt)).not.toHaveLength(0);
  expect(glided.at(-1)).toEqual(nearly(pointedAt));
  await saveScreenshot(alex.page, testInfo, "presence-pointing");
  await saveScreenshot(sam.page, testInfo, "presence-waiting");

  const fitted = await sheetOf(alex.page, day);
  await zoomIn(alex.page, fitted);
  await expect
    .poll(() => topLeftCorner(samsMarker))
    .not.toEqual(nearly(toScreen(fitted, pointedAt)));
  const zoomedMarker = await settled(samsMarker);
  await alex.page.mouse.move(zoomedMarker.x, zoomedMarker.y);
  await expect.poll(() => distance(lastPoint(alex), pointedAt)).toBeLessThan(1);
  await saveScreenshot(alex.page, testInfo, "presence-zoomed");

  await setHidden(sam.page, true);
  await expect.poll(() => kinds(sam.sent).at(-1)).toBe("leave");
  await expectOnAnotherDevice.poll(() => lastHere(alex)).toEqual({ pageId, members: 0 });
  await expectOnAnotherDevice(samsMarker).toHaveCount(0);

  const enteredBefore = entered(sam).length;
  await setHidden(sam.page, false);
  await expect.poll(() => entered(sam).slice(enteredBefore)).toEqual([pageId]);
  await expectOnAnotherDevice.poll(() => lastHere(alex)).toEqual({ pageId, members: 1 });
  await expectOnAnotherDevice(samsMarker).toBeVisible();

  await sam.page.getByRole("button", { name: "Next day" }).click();
  await expect(
    dayPage(
      sam.page,
      await describeDayOfMonth(
        sam.page,
        dayNoOtherCheckOpens.months,
        dayNoOtherCheckOpens.dayOfMonth + 1,
      ),
    ),
  ).toBeVisible();
  await expect.poll(() => entered(sam).length).toBe(enteredBefore + 2);
  await expectOnAnotherDevice.poll(() => lastHere(alex)).toEqual({ pageId, members: 0 });
  await expectOnAnotherDevice(samsMarker).toHaveCount(0);
  await expect(markerOf(sam.page, member)).toHaveCount(0);

  await sam.page.getByRole("button", { name: "Previous day" }).click();
  await expect(dayPage(sam.page, day)).toBeVisible();
  await expectOnAnotherDevice.poll(() => lastHere(alex)).toEqual({ pageId, members: 1 });
  await expectOnAnotherDevice(samsMarker).toBeVisible();

  await openCard(sam.page, "Inbox");
  await expectOnAnotherDevice.poll(() => lastHere(alex)).toEqual({ pageId, members: 0 });
  await expectOnAnotherDevice(samsMarker).toHaveCount(0);
  await openCard(sam.page, "Calendar");
  await expectOnAnotherDevice.poll(() => lastHere(alex)).toEqual({ pageId, members: 1 });
  await expectOnAnotherDevice(samsMarker).toBeVisible();
  await sam.page.context().close();
  await expectOnAnotherDevice.poll(() => lastHere(alex)).toEqual({ pageId, members: 0 });
  await expectOnAnotherDevice(samsMarker).toHaveCount(0);

  await alex.page.context().close();
});

test("leaves the view's page while an item is open in front of it, and comes back once it closes", async ({
  browser,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  test.skip(
    testInfo.project.name !== "ipad",
    "Checked in one viewport, so that two runs don't date a task on the same day at once.",
  );
  const alex = await openAs(browser, testInfo.project.use.baseURL, member);
  await openCard(alex.page, "Inbox");
  const title = await addTask(alex.page, `Shoes ${Date.now()}`);
  await openTaskDetails(alex.page, title);
  await pickTaskWhen(alex.page, await dateOf(alex.page, dayOnlyTheLayersCheckDates));
  await alex.page.getByRole("button", { name: "Save" }).click();
  await closeItem(alex.page, title);
  await saved(alex.page);
  await openCard(alex.page, "Calendar");
  const { pageId } = await openDayNoOtherCheckOpens(alex, dayOnlyTheLayersCheckDates);

  await openFromList(alex.page, title);

  await expect(itemLayer(alex.page, title)).toBeVisible();
  await expect.poll(() => lastPlace(alex)).not.toBe(pageId);
  await closeItem(alex.page, title);
  await expect.poll(() => lastPlace(alex)).toBe(pageId);

  await openTaskDetails(alex.page, title);
  await alex.page.getByRole("button", { name: "Delete task" }).click();
  await alex.page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(taskRow(alex.page, title)).toBeHidden();
  await saved(alex.page);
  await alex.page.context().close();
});

test("shows what someone else types in a shared space's list as they type, and keeps their line theirs", async ({
  browser,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 90_000);
  const baseURL = testInfo.project.use.baseURL;
  const space = `Garden ${Date.now()}`;
  const alex = await openAs(browser, baseURL, member);
  await createSpace(alex.page, space, "shared");
  await openSpace(alex.page, space);
  await alex.page.keyboard.type("Seeds");
  await alex.page.keyboard.press("Escape");
  await saved(alex.page);
  await expect.poll(() => lastHereInList(alex)).toBe(0);

  const sam = await openAs(browser, baseURL, housemate);
  await openSpace(sam.page, space);
  await expectOnAnotherDevice.poll(() => lastHereInList(alex)).toBe(1);
  await expect.poll(() => lastHereInList(sam)).toBe(1);
  expect(kinds(alex.sent)).not.toContain("typing");

  const samsLine = firstLineOf(sam.page, space);
  const alexsLine = firstLineOf(alex.page, space);
  await samsLine.click();
  await sam.page.keyboard.press("End");
  await sam.page.keyboard.type(" and bulbs", { delay: 60 });

  await expectOnAnotherDevice(alexsLine).toHaveValue("Seeds and bulbs");
  await saveScreenshot(alex.page, testInfo, "list-typing-live");
  expect(lastTyped(alex)).toEqual({ text: "Seeds and bulbs", caret: "Seeds and bulbs".length });
  await expect(writerOf(alex.page, housemate)).toBeVisible();
  await expect(alexsLine).not.toBeEditable();
  await expect(writerOf(sam.page, member)).toHaveCount(0);

  await sam.page.keyboard.press("Home");
  await expectOnAnotherDevice.poll(() => lastTyped(alex)?.caret).toBe(0);

  await sam.page.keyboard.press("Escape");
  await saved(sam.page);
  await expectOnAnotherDevice(writerOf(alex.page, housemate)).toHaveCount(0);
  await expect(alexsLine).toBeEditable();
  await expect(alexsLine).toHaveValue("Seeds and bulbs");

  await alexsLine.click();
  await alex.page.keyboard.press("End");
  await alex.page.keyboard.type(", soon");
  await expectOnAnotherDevice(samsLine).toHaveValue("Seeds and bulbs, soon");
  await expect(samsLine).not.toBeEditable();
  await saveScreenshot(sam.page, testInfo, "list-typing-live-other-way");
  await alex.page.keyboard.press("Escape");
  await saved(alex.page);

  const task = await addTask(alex.page, "Order compost");
  const samsTask = taskLine(sam.page, task);
  const alexsTask = alex.page
    .getByRole("list", { name: space })
    .getByRole("textbox", { name: "Task", exact: true })
    .first();
  await expectOnAnotherDevice(samsTask).toBeVisible();
  await samsTask.click();
  await sam.page.keyboard.press("End");
  await sam.page.keyboard.type(" and mulch", { delay: 60 });
  await expectOnAnotherDevice(alexsTask).toHaveValue("Order compost and mulch");
  await expect(alexsTask).not.toBeEditable();
  await sam.page.keyboard.press("Escape");
  await saved(sam.page);
  const renamed = "Order compost and mulch";
  await expectOnAnotherDevice(alexsTask).toBeEditable();

  await openFromList(alex.page, renamed);
  await addUnderOpenTask(alex.page, renamed, "Bark");
  await saved(alex.page);
  await openFromList(sam.page, renamed);
  const samsBark = await documentLine(sam.page, renamed, "Bark");
  const alexsBark = await documentLine(alex.page, renamed, "Bark");
  await samsBark.click();
  await sam.page.keyboard.press("End");
  await sam.page.keyboard.type(" chips", { delay: 60 });
  await expectOnAnotherDevice(alexsBark).toHaveValue("Bark chips");
  await expect(alexsBark).not.toBeEditable();
  await saveScreenshot(alex.page, testInfo, "document-typing-live");
  await sam.page.keyboard.press("Escape");
  await saved(sam.page);
  await closeItem(sam.page, renamed);
  await closeItem(alex.page, renamed);

  await sam.page.context().close();
  await expectOnAnotherDevice.poll(() => lastHereInList(alex)).toBe(0);
  const typedAlone = kinds(alex.sent).length;
  await alexsLine.click();
  await alex.page.keyboard.type(" alone");
  await alex.page.keyboard.press("Escape");
  await saved(alex.page);
  expect(kinds(alex.sent).slice(typedAlone)).not.toContain("typing");

  await alex.page.context().close();
});

test("shows who else writes a task's title in its details over the list, and not from Today", async ({
  browser,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 120_000);
  const baseURL = testInfo.project.use.baseURL;
  const space = `Shed ${Date.now()}`;
  const alex = await openAs(browser, baseURL, member);
  await createSpace(alex.page, space, "shared");
  await openSpace(alex.page, space);
  const task = await addDatedTask(alex.page, await todayInBrowser(alex.page), {
    title: "Oil the hinges",
    time: "10:00",
  });

  const sam = await openAs(browser, baseURL, housemate);
  await openSpace(sam.page, space);
  await expectOnAnotherDevice.poll(() => lastHereInList(alex)).toBe(1);

  await openTaskDetails(alex.page, task);
  const details = taskDetails(alex.page);
  const title = details.getByRole("textbox", { name: "Title", exact: true });
  await title.fill("Oil the gate");
  await taskLine(sam.page, task).click();
  await sam.page.keyboard.press("End");
  await sam.page.keyboard.type(" and locks", { delay: 60 });

  const renamed = "Oil the hinges and locks";
  await expectOnAnotherDevice(title).toHaveValue(renamed);
  await expect(details.getByLabel(`${nameOf(housemate)} is writing here`)).toBeVisible();
  await expect(title).not.toBeEditable();
  await saveScreenshot(alex.page, testInfo, "details-title-written-in-list");

  await sam.page.keyboard.press("Shift+Home");
  await sam.page.keyboard.press("Backspace");
  await expectOnAnotherDevice(title).toHaveValue("");
  const save = details.getByRole("button", { name: "Save" });
  await details.getByLabel("Time", { exact: true }).fill("11:00");
  await expect(save).toBeEnabled();
  await save.click();
  await expect(save).toBeDisabled();
  await sam.page.keyboard.type(renamed, { delay: 30 });
  await expectOnAnotherDevice(title).toHaveValue(renamed);

  await sam.page.keyboard.press("Escape");
  await saved(sam.page);
  await expectOnAnotherDevice(details.getByLabel(/ is writing here$/)).toHaveCount(0);
  await expect(title).toBeEditable();
  await expect(title).toHaveValue(renamed);
  await expect(save).toBeDisabled();
  await expect(alex.page.getByText("Someone else is writing here.")).toHaveCount(0);
  await closeItem(alex.page, renamed);

  await openToday(alex.page);
  await alex.page
    .getByRole("listitem")
    .filter({ hasText: renamed })
    .getByRole("button", { name: /11:00/ })
    .click();
  await taskLine(sam.page, renamed).click();
  await sam.page.keyboard.press("End");
  await sam.page.keyboard.type(" again", { delay: 60 });
  await title.fill("Oil the gate");
  await expect(details.getByLabel(/ is writing here$/)).toHaveCount(0);
  await save.click();
  await expect(alex.page.getByText("Someone else is writing here.")).toBeVisible();
  await saveScreenshot(alex.page, testInfo, "details-title-refused-from-today");

  await sam.page.keyboard.press("Escape");
  await saved(sam.page);
  await sam.page.context().close();
  await alex.page.context().close();
});

test("shows what someone else types on a notebook page as they type", async ({
  browser,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 90_000);
  const baseURL = testInfo.project.use.baseURL;
  const space = `Garden ${Date.now()}`;
  const alex = await openAs(browser, baseURL, member);
  await createSpace(alex.page, space, "shared");
  await openNotebookOf(alex.page, space);
  await alex.page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(alex.page);
  await typeOn(alex.page, freshPage(alex.page), "Seed trays");

  const sam = await openAs(browser, baseURL, housemate);
  await openNotebookOf(sam.page, space);
  const trays = sam.page.getByRole("button", { name: "Seed trays", exact: true });
  await expect(trays).toBeVisible();
  await expectOnAnotherDevice.poll(() => lastHere(alex)?.members).toBe(1);
  await expect(markerOf(sam.page, member)).toBeVisible();
  await saveScreenshot(sam.page, testInfo, "page-maker-here");

  await trays.click();
  await sam.page.keyboard.press("End");
  await sam.page.keyboard.type(" and pots", { delay: 60 });

  await expectOnAnotherDevice(
    alex.page.getByRole("button", { name: "Seed trays and pots", exact: true }),
  ).toBeVisible();
  expect(lastTyped(alex)).toEqual({ text: "Seed trays and pots", caret: 19 });
  await expect(writerOf(alex.page, housemate)).toBeVisible();
  await saveScreenshot(alex.page, testInfo, "page-typing-live");

  await sam.page.keyboard.press("Escape");
  await saved(sam.page);
  await expectOnAnotherDevice(writerOf(alex.page, housemate)).toHaveCount(0);
  await expect(
    alex.page.getByRole("button", { name: "Seed trays and pots", exact: true }),
  ).toBeVisible();

  await sam.page.context().close();
  await alex.page.context().close();
});

test(
  "lifts a sticker someone else carries, moves it up and down with them, and settles it where it's dropped",
  { tag: oneViewport },
  async ({ browser }, testInfo) => {
    test.setTimeout(bundleBuildTimeout + 90_000);
    const baseURL = testInfo.project.use.baseURL;
    const space = `Balcony ${Date.now()}`;
    const alex = await openAs(browser, baseURL, member);
    await createSpace(alex.page, space, "shared");
    await openSpace(alex.page, space);
    const date = await dateOf(alex.page, dayOnlyCarryingUses);
    const title = await addDatedTask(alex.page, date, {
      title: `Repot the fern ${Date.now()}`,
      time: "10:00",
    });
    await openCard(alex.page, "Calendar");
    const { pageId, name: day } = await openDayNoOtherCheckOpens(alex, dayOnlyCarryingUses);
    const sam = await openAs(browser, baseURL, housemate);
    await openDayNoOtherCheckOpens(sam, dayOnlyCarryingUses);
    await expectOnAnotherDevice.poll(() => lastHere(alex)).toEqual({ pageId, members: 1 });
    await expect.poll(() => lastHere(sam)).toEqual({ pageId, members: 1 });

    const samsSticker = stickerOf(sam.page, title);
    const alexsSticker = stickerOf(alex.page, title);
    const resting = await restingBoxOf(alex.page, alexsSticker);
    const taken = await restingBoxOf(sam.page, samsSticker);
    const grab = { x: taken.x + taken.width / 2, y: taken.y + taken.height / 2 };
    await sam.page.mouse.move(grab.x, grab.y);
    await sam.page.mouse.down();
    await expect.poll(() => carried(sam)).toBe(true);
    const carriedTo = { x: grab.x + 60, y: grab.y + 120 };
    await sam.page.mouse.move(carriedTo.x, carriedTo.y, { steps: 12 });
    const pointer = await onPage(sam.page, day, carriedTo);
    await expect.poll(() => distance(lastPoint(sam), pointer)).toBeLessThan(1);
    await expectOnAnotherDevice
      .poll(async () => (await boxOf(alexsSticker)).y - resting.y)
      .toBeGreaterThan(100);
    const carriedBox = await restingBoxOf(alex.page, alexsSticker);
    expect(Math.abs(middleOf(carriedBox).x - middleOf(resting).x)).toBeLessThan(1);
    await saveScreenshot(alex.page, testInfo, "sticker-carried-by-someone-else");
    await saveScreenshot(sam.page, testInfo, "sticker-carried");

    await sam.page.mouse.up();
    await saved(sam.page);
    const dropped = await restingBoxOf(sam.page, samsSticker);
    await expectOnAnotherDevice
      .poll(async () => {
        const box = await restingBoxOf(alex.page, alexsSticker);
        return Math.abs(box.y - dropped.y) < 1 && Math.abs(box.x - resting.x) < 1;
      })
      .toBe(true);

    const before = await restingBoxOf(alex.page, alexsSticker);
    const again = middleOf(dropped);
    await sam.page.mouse.move(again.x, again.y);
    await sam.page.mouse.down();
    await sam.page.mouse.move(again.x, again.y - 80, { steps: 8 });
    await expectOnAnotherDevice
      .poll(async () => before.y - (await boxOf(alexsSticker)).y)
      .toBeGreaterThan(60);
    await sam.page.context().close();
    await expectOnAnotherDevice.poll(() => lastHere(alex)).toEqual({ pageId, members: 0 });
    await expectOnAnotherDevice
      .poll(async () => {
        const box = await restingBoxOf(alex.page, alexsSticker);
        return Math.abs(box.y - before.y) < 1;
      })
      .toBe(true);
  },
);

test(
  "carries a sticker someone else drags across a week's days, holds it there while they're asked, and settles it on the day they move it to",
  { tag: oneViewport },
  async ({ browser }, testInfo) => {
    test.setTimeout(bundleBuildTimeout + 90_000);
    const baseURL = testInfo.project.use.baseURL;
    const space = `Hallway ${Date.now()}`;
    const alex = await openAs(browser, baseURL, member);
    await createSpace(alex.page, space, "shared");
    await openSpace(alex.page, space);
    const weeks = weekOnlyCarryingUses;
    const date = await weekdayDateInBrowser(alex.page, weeks, 1);
    const title = await addDatedTask(alex.page, date, {
      title: `Bins out ${Date.now()}`,
      time: "10:00",
    });
    await openCard(alex.page, "Calendar");
    await openWeek(alex.page, weeks);
    const sam = await openAs(browser, baseURL, housemate);
    await openWeek(sam.page, weeks);
    const pageId = `week:${await weekdayDateInBrowser(alex.page, weeks, 0)}`;
    await expectOnAnotherDevice.poll(() => lastHere(alex)).toEqual({ pageId, members: 1 });
    await expect.poll(() => lastHere(sam)).toEqual({ pageId, members: 1 });

    const tuesday = dayLabel(sam.page, await describeWeekday(sam.page, weeks, 1));
    const wednesday = dayLabel(sam.page, await describeWeekday(sam.page, weeks, 2));
    const across =
      (await restingBoxOf(sam.page, wednesday)).x - (await restingBoxOf(sam.page, tuesday)).x;
    const alexsSticker = stickerOf(alex.page, title);
    const resting = await restingBoxOf(alex.page, alexsSticker);
    const taken = await restingBoxOf(sam.page, stickerOf(sam.page, title));
    const grab = middleOf(taken);
    await sam.page.mouse.move(grab.x, grab.y);
    await sam.page.mouse.down();
    await sam.page.mouse.move(grab.x + across, grab.y, { steps: 12 });
    await sam.page.mouse.up();
    const question = sam.page.getByRole("dialog", { name: new RegExp(`^Move “${title}” to `) });
    await expect(question).toBeVisible();
    await expectOnAnotherDevice
      .poll(async () => (await boxOf(alexsSticker)).x - resting.x)
      .toBeGreaterThan(across / 2);
    expect(sam.sent.findLast(({ case: kind }) => kind === "point")?.value).toMatchObject({
      stickerId: expect.stringMatching(/./),
    });
    await saveScreenshot(alex.page, testInfo, "week-sticker-held-for-someone-else");

    await question.getByRole("button", { name: "Move it" }).click();
    await saved(sam.page);
    await expectOnAnotherDevice
      .poll(async () => {
        const box = await restingBoxOf(alex.page, alexsSticker);
        return Math.abs(box.x - (resting.x + across)) < 1 && Math.abs(box.y - resting.y) < 1;
      })
      .toBe(true);

    await sam.page.context().close();
    await alex.page.context().close();
  },
);

async function openDayNoOtherCheckOpens(device: Member, day = dayNoOtherCheckOpens) {
  const name = await openDayInMonth(device.page, day.months, day.dayOfMonth);
  await expect(dayPage(device.page, name)).toBeVisible();
  await restingBoxOf(device.page, dayPage(device.page, name));
  const pageId = `day:${await dateOf(device.page, day)}`;
  await expect.poll(() => entered(device).at(-1)).toBe(pageId);
  return { pageId, name };
}

async function dateOf(page: Page, day: typeof dayNoOtherCheckOpens): Promise<string> {
  return page.evaluate(
    ([ahead, of]) => {
      const now = new Date();
      const date = new Date(now.getFullYear(), now.getMonth() + ahead, of);
      const pad = (value: number) => String(value).padStart(2, "0");
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    },
    [day.months, day.dayOfMonth] as const,
  );
}

async function openAs(browser: Browser, baseURL: string | undefined, email: string) {
  const page = await (await browser.newContext({ baseURL })).newPage();
  const device: Member = { page, sent: [], received: [] };
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      if (typeof payload !== "string")
        device.sent.push(fromBinary(DeviceMessageSchema, payload).message);
    });
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload !== "string") {
        device.received.push(fromBinary(HouseholdMessageSchema, payload).message);
      }
    });
  });
  await signIn(page, email);
  await upToDate(page);
  await openCard(page, "Calendar");
  return device;
}

function carried({ sent }: Member) {
  return sent.some((message) => message.case === "point" && message.value.stickerId !== "");
}

function middleOf(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function kinds(messages: (Sent | Received)[]) {
  return messages.map(({ case: kind }) => kind);
}

function entered({ sent }: Member) {
  return sent.flatMap((message) => (message.case === "enter" ? [message.value.pageId] : []));
}

function lastPlace({ sent }: Member) {
  const last = sent.findLast(({ case: kind }) => kind === "enter" || kind === "leave");
  return last?.case === "enter" ? last.value.pageId : null;
}

function lastHere({ received }: Member) {
  const here = received.findLast(
    (message) => message.case === "here" && message.value.listSpaceId === "",
  );
  return here?.case === "here"
    ? { pageId: here.value.pageId, members: here.value.members.length }
    : null;
}

function lastHereInList({ received }: Member) {
  const here = received.findLast(
    (message) => message.case === "here" && message.value.listSpaceId !== "",
  );
  return here?.case === "here" ? here.value.members.length : null;
}

function lastTyped({ received }: Member) {
  const typed = received.findLast(({ case: kind }) => kind === "typed");
  return typed?.case === "typed" ? { text: typed.value.text, caret: typed.value.caret } : null;
}

function firstLineOf(page: Page, space: string) {
  return page.getByRole("list", { name: space }).getByRole("textbox").first();
}

function writerOf(page: Page, email: string) {
  return page.getByLabel(`${nameOf(email)} is writing here`);
}

function nameOf(email: string) {
  return email.split("@")[0];
}

function markerOf(page: Page, email: string) {
  return page.getByLabel(`${email.split("@")[0]} is on this page`);
}

async function topLeftCorner(marker: Locator): Promise<Point> {
  const box = await marker.boundingBox();
  if (!box) throw new Error("The marker isn't shown");
  return { x: box.x, y: box.y };
}

async function sheetOf(page: Page, day: string): Promise<Sheet> {
  const box = await page.getByLabel(day).boundingBox();
  if (!box) throw new Error("The page isn't shown");
  return { box, camera: fittedCamera(besideItsHours(box), a4Portrait) };
}

function besideItsHours(box: Box): Desk {
  const { width, gap } = sizes.aroundPage.hours;
  return { ...box, aside: width + gap };
}

function toPage({ box, camera }: Sheet, at: Point): Point {
  return pointOnPage(camera, { x: at.x - box.x, y: at.y - box.y });
}

async function onPage(page: Page, day: string, at: Point): Promise<Point> {
  return toPage(await sheetOf(page, day), at);
}

function toScreen({ box, camera }: Sheet, { x, y }: Point): Point {
  return { x: box.x + camera.x + x * camera.scale, y: box.y + camera.y + y * camera.scale };
}

async function zoomIn(page: Page, { box }: Sheet) {
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 3);
  await page.keyboard.down("Control");
  for (let step = 0; step < 4; step++) await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
}

async function settled(marker: Locator): Promise<Point> {
  let before = await topLeftCorner(marker);
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const now = await topLeftCorner(marker);
    if (now.x === before.x && now.y === before.y) return now;
    before = now;
  }
}

function lastPoint({ sent }: Member): Point | null {
  const point = sent.findLast(({ case: kind }) => kind === "point");
  return point?.case === "point" ? { x: point.value.x, y: point.value.y } : null;
}

function distance(from: Point | null, to: Point): number {
  return from ? Math.hypot(from.x - to.x, from.y - to.y) : Number.POSITIVE_INFINITY;
}

async function pointAtMiddleOfPage(page: Page, day: string): Promise<Point> {
  const sheet = await sheetOf(page, day);
  const { box } = sheet;
  const end = { x: box.x + box.width / 2 + 20, y: box.y + box.height / 2 };
  await page.mouse.move(end.x - 40, end.y);
  await page.mouse.move(end.x, end.y, { steps: 5 });
  return toPage(sheet, end);
}

async function startRecordingPath(page: Page, email: string, day: string) {
  const markerLabel = `${email.split("@")[0]} is on this page`;
  const recording = await page.evaluateHandle(
    ([marker, sheet]) => {
      const recorded = { seen: [] as { at: Point; box: Box }[], stopped: false };
      const frame = () => {
        const at = document.querySelector(`[aria-label="${marker}"]`)?.getBoundingClientRect();
        const box = document.querySelector(`[aria-label="${sheet}"]`)?.getBoundingClientRect();
        if (at && box) {
          recorded.seen.push({
            at: { x: at.left, y: at.top },
            box: { x: box.left, y: box.top, width: box.width, height: box.height },
          });
        }
        if (!recorded.stopped) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      return recorded;
    },
    [markerLabel, day] as const,
  );
  return async (): Promise<Point[]> => {
    const frames = await recording.evaluate((recorded) => {
      recorded.stopped = true;
      return recorded.seen;
    });
    await recording.dispose();
    return frames.map(({ at, box }) =>
      toPage({ box, camera: fittedCamera(besideItsHours(box), a4Portrait) }, at),
    );
  };
}

function between(path: Point[], from: Point, to: Point): Point[] {
  const inside = (value: number, a: number, b: number) =>
    value > Math.min(a, b) + 1 && value < Math.max(a, b) - 1;
  const distinct = new Map(path.map((point) => [`${point.x},${point.y}`, point]));
  return [...distinct.values()].filter(
    ({ x, y }) => inside(x, from.x, to.x) && inside(y, from.y, to.y),
  );
}

function nearly({ x, y }: Point) {
  return { x: expect.closeTo(x, 0), y: expect.closeTo(y, 0) };
}

function setHidden(page: Page, hidden: boolean) {
  return page.evaluate((isHidden) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (isHidden ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}
