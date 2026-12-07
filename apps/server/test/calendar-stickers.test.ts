import { reset, runInDurableObject } from "cloudflare:test";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  a4Portrait,
  dayColumn,
  dayTimeline,
  encodeSamples,
  heightOfTime,
  itemPageId,
  newId,
  weekPageSize,
} from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type Sticker, StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { type ChangeResult, type Row, RowKind } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { placeAllCalendarStickers } from "../src/calendar-stickers";
import { fakeGoogle } from "../src/fake-google";
import { theHousehold } from "../src/household";
import { householdMigrations, runJobs } from "../src/migrations";
import { connectGoogle, work } from "./calendar-helpers";
import {
  type ChangeInit,
  Device,
  idOf,
  itemCreate,
  itemDelete,
  itemSetDate,
  itemSetRepeat,
  itemSetTime,
  pageCreate,
  signIn,
  stickerMove,
  stickerPlace,
  strokeAdd,
  taskTick,
  taskUntick,
} from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";
const date = "2026-11-17";

const devices: Device[] = [];

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  vi.useRealTimers();
  fakeGoogle.reset();
  await reset();
});

async function connect(email: string): Promise<{ device: Device; memberId: string }> {
  const { memberId, token } = await signIn(email);
  const device = await Device.connect(token);
  devices.push(device);
  await device.welcome();
  return { device, memberId };
}

type Known = {
  stickers: Map<string, Sticker>;
  items: Set<string>;
  pages: Set<string>;
  spaces: Map<string, SpaceKind>;
};

async function knownBy(device: Device): Promise<Known> {
  const rows: Row[] = (await device.catchUp()).flatMap(({ rows }) => rows);
  const known: Known = {
    stickers: new Map(),
    items: new Set(),
    pages: new Set(),
    spaces: new Map(),
  };
  for (const { row } of rows) {
    if (row.case === "sticker") known.stickers.set(row.value.id, row.value);
    if (row.case === "item") known.items.add(row.value.id);
    if (row.case === "page") known.pages.add(row.value.id);
    if (row.case === "space") known.spaces.set(row.value.id, row.value.kind);
    if (row.case === "deleted" && row.value.kind === RowKind.STICKER) {
      known.stickers.delete(row.value.id);
    }
    if (row.case === "deleted" && row.value.kind === RowKind.PAGE) {
      known.pages.delete(row.value.id);
    }
  }
  return known;
}

async function spaceOf(device: Device, kind: SpaceKind): Promise<string> {
  const { spaces } = await knownBy(device);
  return [...spaces].find(([, each]) => each === kind)?.[0] ?? "";
}

async function calendarStickers(device: Device, itemId: string) {
  const { stickers } = await knownBy(device);
  return [...stickers.values()].filter(
    (sticker) => sticker.itemId === itemId && sticker.occurrence !== "",
  );
}

function daysOf(stickers: Sticker[]) {
  return stickers.map(({ pageId, occurrence }) => `${pageId} ${occurrence}`).sort();
}

function onDays(...dates: string[]) {
  return dates.map((each) => `day:${each} ${each}`).sort();
}

function dayPage(on = date): ChangeInit {
  return pageCreate({ pageId: `day:${on}`, kind: PageKind.DAY, ...a4Portrait });
}

function newTask(spaceId: string, on = date) {
  const task = itemCreate({ spaceId, date: on });
  return { itemId: idOf(task), changes: [task] };
}

const timeline = dayTimeline(a4Portrait);

function heightAt(minutes: number): number {
  return Math.round(heightOfTime(timeline, minutes) * 100) / 100;
}

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

describe("stickers on calendar pages", () => {
  it("places a sticker on a day's page, which every member receives, even one who can't see its item", async () => {
    const alexs = await connect(alex);
    const sams = await connect(sam);
    const personal = await spaceOf(alexs.device, SpaceKind.PERSONAL);
    const task = newTask(personal);
    const placed = stickerPlace({
      pageId: `day:${date}`,
      itemId: task.itemId,
      occurrence: date,
      x: dayColumn.left,
      y: heightAt(9 * 60),
    });

    const committed = await alexs.device.push(
      ...task.changes,
      itemSetTime(task.itemId, "09:00"),
      dayPage(),
      placed,
    );

    expect(committed.results.map(resultOf).every(({ committed }) => committed)).toBe(true);
    const seen = await knownBy(sams.device);
    expect(seen.items.has(task.itemId)).toBe(false);
    expect(seen.stickers.get(idOf(placed))).toMatchObject({
      pageId: `day:${date}`,
      x: dayColumn.left,
      y: heightAt(9 * 60),
      height: 0,
      placedBy: alexs.memberId,
    });
  });

  it.each([
    [
      "without a day",
      { occurrence: "" },
      "A sticker on a calendar page must say which day it's on.",
    ],
    [
      "on a day its page doesn't show",
      { occurrence: "2026-12-01" },
      "A sticker must be on a day its page shows.",
    ],
    [
      "that isn't a day",
      { occurrence: "2026-11-31" },
      "A sticker must be on a day its page shows.",
    ],
  ])("refuses a sticker on a day's page %s", async (_, change, reason) => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox);
    await device.push(...task.changes, dayPage());

    const pageId = `day:${date}`;
    const committed = await device.push(stickerPlace({ pageId, itemId: task.itemId, ...change }));

    expect(resultOf(committed.results[0])).toEqual({ refused: reason });
  });

  it.each([
    ["week", "week:2026-11-16", PageKind.WEEK],
    ["month", "month:2026-11", PageKind.MONTH],
  ])("refuses a sticker on a %s's page", async (_, pageId, kind) => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox);
    await device.push(...task.changes, pageCreate({ pageId, kind, ...weekPageSize }));

    const committed = await device.push(
      stickerPlace({ pageId, itemId: task.itemId, occurrence: date }),
    );

    expect(resultOf(committed.results[0])).toEqual({
      refused: "A week's or a month's page takes no stickers: they go on their day's page.",
    });
  });

  it("refuses a day for a sticker that isn't on a calendar page", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const holder = newTask(inbox);
    const task = newTask(inbox);
    const pageId = itemPageId(holder.itemId);
    const onBody = stickerPlace({ pageId, itemId: task.itemId });
    await device.push(
      ...holder.changes,
      ...task.changes,
      pageCreate({ pageId, kind: PageKind.ITEM, itemId: holder.itemId, ...a4Portrait }),
      onBody,
    );

    const committed = await device.push(stickerMove(idOf(onBody), 36, 90, {}, date));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "Only a sticker on a calendar page is on a day.",
    });
  });
});

describe("keeping a task's sticker on its day's page", () => {
  it("places a task with a date and a time at its time on its day's page, when the device didn't", async () => {
    const alexs = await connect(alex);
    const sams = await connect(sam);
    const inbox = await spaceOf(alexs.device, SpaceKind.INBOX);
    const task = newTask(inbox);

    await alexs.device.push(...task.changes, itemSetTime(task.itemId, "09:00"));

    const stickers = await calendarStickers(sams.device, task.itemId);
    expect(daysOf(stickers)).toEqual(onDays(date));
    expect(stickers[0]).toMatchObject({
      x: dayColumn.left,
      y: heightAt(9 * 60),
      height: 0,
      kind: StickerKind.TASK,
      placedBy: alexs.memberId,
    });
    const { pages } = await knownBy(sams.device);
    expect([...pages].filter((pageId) => !pageId.startsWith("space:"))).toEqual([`day:${date}`]);
  });

  it("places no sticker for a task without a time, and takes it off when its time is cleared", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox);

    await device.push(...task.changes);
    const undated = await calendarStickers(device, task.itemId);
    await device.push(itemSetTime(task.itemId, "19:30"));
    const timed = await calendarStickers(device, task.itemId);
    await device.push(itemSetTime(task.itemId, ""));

    expect(undated).toEqual([]);
    expect(timed[0]).toMatchObject({ y: heightAt(19 * 60 + 30) });
    expect(await calendarStickers(device, task.itemId)).toEqual([]);
  });

  it("adds nothing when the device placed it itself, in the same push", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox);
    const placed = stickerPlace({
      pageId: `day:${date}`,
      itemId: task.itemId,
      occurrence: date,
      x: dayColumn.left,
      y: heightAt(9 * 60),
    });

    await device.push(...task.changes, itemSetTime(task.itemId, "09:00"), dayPage(), placed);

    expect((await calendarStickers(device, task.itemId)).map(({ id }) => id)).toEqual([
      idOf(placed),
    ]);
  });

  it("moves it to the task's new date, and removes it when the date is cleared", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox);
    await device.push(...task.changes, itemSetTime(task.itemId, "09:00"));

    await device.push(itemSetDate(task.itemId, "2026-11-19"));
    const moved = await calendarStickers(device, task.itemId);
    await device.push(itemSetDate(task.itemId, ""));

    expect(daysOf(moved)).toEqual(onDays("2026-11-19"));
    expect(moved[0]).toMatchObject({ y: heightAt(9 * 60) });
    expect(await calendarStickers(device, task.itemId)).toEqual([]);
  });

  it("puts a sticker dragged elsewhere back where its time puts it", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox);
    await device.push(...task.changes, itemSetTime(task.itemId, "09:00"));
    const [sticker] = await calendarStickers(device, task.itemId);

    await device.push(stickerMove(sticker?.id ?? "", 300, 600));

    expect(await calendarStickers(device, task.itemId)).toEqual([
      expect.objectContaining({ id: sticker?.id, x: dayColumn.left, y: heightAt(9 * 60) }),
    ]);
  });

  it("keeps a repeating task's ticked day, places it on its next date, and unticking removes it", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox);
    await device.push(
      ...task.changes,
      itemSetTime(task.itemId, "09:00"),
      itemSetRepeat(task.itemId, "FREQ=WEEKLY;BYDAY=TU"),
    );

    await device.push(taskTick({ itemId: task.itemId, occurrence: date, nextDate: "2026-11-24" }));

    expect(daysOf(await calendarStickers(device, task.itemId))).toEqual(onDays(date, "2026-11-24"));

    await device.push(taskUntick({ itemId: task.itemId, occurrence: date }));

    expect(daysOf(await calendarStickers(device, task.itemId))).toEqual(onDays(date));
  });
});

describe("calendar stickers of events", () => {
  async function withCalendar(timeZone: string) {
    const { memberId, token } = await signIn(alex);
    const device = await Device.connect(token);
    devices.push(device);
    await device.welcome();
    await connectGoogle(token, { timeZone });
    await work();
    return { device, memberId, personal: await spaceOf(device, SpaceKind.PERSONAL) };
  }

  function eventAt(spaceId: string, startsAt: string, endsAt: string, title = "Dinner") {
    return itemCreate({
      spaceId,
      kind: ItemKind.EVENT,
      title,
      startsAt: timestampFromMs(Date.parse(startsAt)),
      endsAt: timestampFromMs(Date.parse(endsAt)),
    });
  }

  function allDay(spaceId: string, startsOn: string, endsOn: string) {
    return itemCreate({ spaceId, kind: ItemKind.EVENT, title: "Away", startsOn, endsOn });
  }

  it("runs an event's sticker down its day's timeline, from when it starts to when it ends in its calendar's time zone", async () => {
    const { device, personal } = await withCalendar("Europe/Madrid");
    const event = eventAt(personal, "2026-11-20T08:00:00Z", "2026-11-20T09:30:00Z");

    await device.push(event);

    expect(await calendarStickers(device, idOf(event))).toEqual([
      expect.objectContaining({
        pageId: "day:2026-11-20",
        x: dayColumn.left,
        y: heightAt(9 * 60),
        height: expect.closeTo(heightAt(10 * 60 + 30) - heightAt(9 * 60)),
        kind: StickerKind.EVENT,
      }),
    ]);
  });

  it("steps an event right of one it overlaps, and back once that one is deleted", async () => {
    const { device, personal } = await withCalendar("Europe/Madrid");
    const first = eventAt(personal, "2026-11-20T08:00:00Z", "2026-11-20T09:30:00Z", "Dentist");
    const second = eventAt(personal, "2026-11-20T09:00:00Z", "2026-11-20T10:00:00Z", "Call");
    await device.push(first, second);
    const [stepped] = await calendarStickers(device, idOf(second));

    await device.push(itemDelete(idOf(first)));

    expect(stepped).toMatchObject({ x: dayColumn.left + dayColumn.step });
    expect(await calendarStickers(device, idOf(second))).toEqual([
      expect.objectContaining({ id: stepped?.id, x: dayColumn.left }),
    ]);
  });

  it("lays out the day again when Google deletes an event", async () => {
    const { device, personal } = await withCalendar("Europe/Madrid");
    const first = eventAt(personal, "2026-11-20T08:00:00Z", "2026-11-20T09:30:00Z", "Dentist");
    const second = eventAt(personal, "2026-11-20T09:00:00Z", "2026-11-20T10:00:00Z", "Call");
    await device.push(first, second);
    await work();
    const [calendarId = ""] = [...fakeGoogle.calendars]
      .filter(([, calendar]) => calendar.name === "Foyer · Personal")
      .map(([id]) => id);
    const dentist = fakeGoogle.eventsOf(calendarId).find(({ summary }) => summary === "Dentist");

    fakeGoogle.removeEvent(calendarId, dentist?.id ?? "");
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60_000 });
    await work();

    expect(await calendarStickers(device, idOf(first))).toEqual([]);
    expect(await calendarStickers(device, idOf(second))).toEqual([
      expect.objectContaining({ x: dayColumn.left }),
    ]);
  });

  it("puts an event that lasts into the next days in their heads", async () => {
    const { device, personal } = await withCalendar("Europe/Madrid");
    const event = eventAt(personal, "2026-11-20T19:00:00Z", "2026-11-22T09:00:00Z");

    await device.push(event);

    const stickers = await calendarStickers(device, idOf(event));
    const on = (day: string) => stickers.find(({ occurrence }) => occurrence === day);
    expect(daysOf(stickers)).toEqual(onDays("2026-11-20", "2026-11-21", "2026-11-22"));
    expect(on("2026-11-20")).toMatchObject({ y: heightAt(20 * 60) });
    expect(on("2026-11-21")).toMatchObject({ x: dayColumn.left, y: dayColumn.slots[0], height: 0 });
    expect(on("2026-11-22")).toMatchObject({ x: dayColumn.left, y: dayColumn.slots[0], height: 0 });
  });

  it("puts all-day events in their days' heads, those over several days first", async () => {
    const { device, personal } = await withCalendar("Europe/Madrid");
    const oneDay = allDay(personal, "2026-11-21", "2026-11-21");
    const severalDays = allDay(personal, "2026-11-20", "2026-11-22");

    await device.push(oneDay, severalDays);

    const [single] = await calendarStickers(device, idOf(oneDay));
    const several = await calendarStickers(device, idOf(severalDays));
    expect(daysOf(several)).toEqual(onDays("2026-11-20", "2026-11-21", "2026-11-22"));
    expect(several.find(({ occurrence }) => occurrence === "2026-11-21")).toMatchObject({
      y: dayColumn.slots[0],
    });
    expect(single).toMatchObject({ pageId: "day:2026-11-21", y: dayColumn.slots[1] });
  });

  it("refuses a time of day on an event, which has its own time", async () => {
    const { device, personal } = await withCalendar("Europe/Madrid");
    const event = eventAt(personal, "2026-11-20T08:00:00Z", "2026-11-20T09:30:00Z");
    await device.push(event);

    const committed = await device.push(itemSetTime(idOf(event), "19:00"));

    expect(resultOf(committed.results[0])).toEqual({ refused: "Only tasks have a time of day." });
  });

  it("places an event on the day it starts in its calendar's time zone", async () => {
    const { device, personal } = await withCalendar("Asia/Tokyo");
    const event = eventAt(personal, "2026-11-20T19:00:00Z", "2026-11-20T21:00:00Z");

    await device.push(event);

    expect(daysOf(await calendarStickers(device, idOf(event)))).toEqual(onDays("2026-11-21"));
  });

  it("moves an event's sticker that a device placed on another day to its own", async () => {
    const { device, personal } = await withCalendar("Asia/Tokyo");
    const event = eventAt(personal, "2026-11-20T19:00:00Z", "2026-11-20T21:00:00Z");

    await device.push(
      event,
      dayPage("2026-11-20"),
      stickerPlace({
        pageId: "day:2026-11-20",
        itemId: idOf(event),
        kind: StickerKind.EVENT,
        occurrence: "2026-11-20",
      }),
    );

    expect(daysOf(await calendarStickers(device, idOf(event)))).toEqual(onDays("2026-11-21"));
  });

  it("moves an event's sticker when its calendar's time zone puts it on another day", async () => {
    const { device, personal } = await withCalendar("America/Santo_Domingo");
    const event = eventAt(personal, "2026-11-21T03:30:00Z", "2026-11-21T03:55:00Z");
    await device.push(event);
    const before = daysOf(await calendarStickers(device, idOf(event)));

    for (const [, calendar] of fakeGoogle.calendars) calendar.timeZone = "Europe/Madrid";
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60_000 });
    await work();

    expect(before).toEqual(onDays("2026-11-20"));
    expect(daysOf(await calendarStickers(device, idOf(event)))).toEqual(onDays("2026-11-21"));
  });

  it("puts an event's sticker back on its day when Google refuses a change to its time", async () => {
    const { device, personal } = await withCalendar("Europe/Madrid");
    const event = eventAt(personal, "2026-11-20T19:00:00Z", "2026-11-20T21:00:00Z");
    await device.push(event);
    await work();
    vi.spyOn(console, "error").mockImplementation(() => {});

    fakeGoogle.refusingEvents = true;
    await device.push({
      changeId: newId(),
      at: timestampFromMs(Date.now()),
      change: {
        case: "eventSetTime",
        value: {
          itemId: idOf(event),
          startsAt: timestampFromMs(Date.parse("2026-11-23T19:00:00Z")),
          endsAt: timestampFromMs(Date.parse("2026-11-23T21:00:00Z")),
        },
      },
    });
    const moved = daysOf(await calendarStickers(device, idOf(event)));
    await work();

    expect(moved).toEqual(onDays("2026-11-23"));
    expect(daysOf(await calendarStickers(device, idOf(event)))).toEqual(onDays("2026-11-20"));
  });

  it("places an event added in Google, and moves it when Google changes its day", async () => {
    const { device } = await withCalendar("Europe/Madrid");
    const [calendarId = ""] = [...fakeGoogle.calendars]
      .filter(([, calendar]) => calendar.name === "Foyer · Personal")
      .map(([id]) => id);
    const added = fakeGoogle.addEvent(calendarId, {
      summary: "Bins",
      start: { date: "2026-11-24" },
      end: { date: "2026-11-25" },
    });
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60_000 });
    await work();
    const { items } = await knownBy(device);
    const itemId = [...items].at(-1) ?? "";

    expect(daysOf(await calendarStickers(device, itemId))).toEqual(onDays("2026-11-24"));

    fakeGoogle.changeEvent(calendarId, added.id, {
      start: { date: "2026-11-26" },
      end: { date: "2026-11-27" },
    });
    vi.setSystemTime(Date.now() + 60_000);
    await work();

    expect(daysOf(await calendarStickers(device, itemId))).toEqual(onDays("2026-11-26"));
  });
});

describe("calendar stickers from before day pages alone held them", () => {
  it("takes week and month pages away, with what's on them, and lays out the days again", async () => {
    const { device, memberId } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const timed = newTask(inbox);
    const untimed = newTask(inbox);
    const week = pageCreate({ pageId: "week:2026-11-16", kind: PageKind.WEEK, ...weekPageSize });
    const samples = encodeSamples({ x: [10, 200], y: [10, 60], time: [0, 40] });
    await device.push(
      ...timed.changes,
      ...untimed.changes,
      itemSetTime(timed.itemId, "09:00"),
      week,
      strokeAdd({ pageId: "week:2026-11-16", samples, size: 2 }),
    );
    const [timedSticker] = await calendarStickers(device, timed.itemId);
    const onWeek = newId();
    const untimedOnDay = newId();

    await runInDurableObject(theHousehold(), async (_, { storage }) => {
      const { sql } = storage;
      const sticker = (id: string, pageId: string, itemId: string) =>
        sql.exec(
          `INSERT INTO stickers (id, page_id, x, y, kind, item_id, occurrence, placed_at,
             placed_change_id, placed_by, seq)
           VALUES (?, ?, 20, 600, 'task', ?, ?, 0, '', ?, 1)`,
          id,
          pageId,
          itemId,
          date,
          memberId,
        );
      sticker(onWeek, "week:2026-11-16", timed.itemId);
      sticker(untimedOnDay, `day:${date}`, untimed.itemId);
      sql.exec("UPDATE stickers SET y = 600 WHERE id = ?", timedSticker?.id ?? "");
      sql.exec("ALTER TABLE stickers DROP COLUMN height");
      const daysAlone = householdMigrations.find(
        (migration) =>
          typeof migration === "function" && String(migration).includes("place calendar stickers"),
      );
      if (typeof daysAlone === "function") daysAlone(sql);
      runJobs(storage, { "place calendar stickers": placeAllCalendarStickers });
    });

    const known = await knownBy(device);
    expect(known.pages.has("week:2026-11-16")).toBe(false);
    expect(known.stickers.has(onWeek)).toBe(false);
    expect(known.stickers.has(untimedOnDay)).toBe(false);
    expect(known.stickers.get(timedSticker?.id ?? "")).toMatchObject({ y: heightAt(9 * 60) });
    const ink = (await device.catchUpInk("week:2026-11-16")).flatMap(({ rows }) => rows);
    expect(ink.filter(({ row }) => row.case === "stroke")).toEqual([]);
  });

  it("places the stickers of items dated before calendar stickers, once the household starts", async () => {
    const { memberId } = await signIn(alex);
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const itemId = newId();

    await runInDurableObject(theHousehold(), async (_, { storage }) => {
      const { sql } = storage;
      sql.exec(
        `INSERT INTO items (id, kind, space_id, title, description, date, time, created_by,
           created_at, seq, space_at, space_change_id, title_at, title_change_id, description_at,
           description_change_id, date_at, date_change_id)
         VALUES (?, 'task', ?, 'Water the plants', '', ?, '09:00', ?, 0, 1, 0, '', 0, '', 0, '',
           0, '')`,
        itemId,
        inbox,
        date,
        memberId,
      );
      sql.exec("INSERT INTO household_jobs (name) VALUES ('place calendar stickers')");
      runJobs(storage, { "place calendar stickers": placeAllCalendarStickers });
    });

    const stickers = await calendarStickers(device, itemId);
    expect(daysOf(stickers)).toEqual(onDays(date));
    expect(stickers.every(({ placedBy }) => placedBy === memberId)).toBe(true);
  });

  it("runs each queued job once, and leaves a job it doesn't know for code that does", async () => {
    const ran: string[] = [];
    const job = (name: string) => () => {
      ran.push(name);
    };

    await runInDurableObject(theHousehold(), async (_, { storage }) => {
      storage.sql.exec("INSERT INTO household_jobs (name) VALUES ('first'), ('later')");
      runJobs(storage, { first: job("first") });
      runJobs(storage, { first: job("first"), later: job("later") });
      runJobs(storage, { first: job("first"), later: job("later") });
    });

    expect(ran).toEqual(["first", "later"]);
  });

  it("runs a job that failed again next time", async () => {
    let tries = 0;
    vi.spyOn(console, "error").mockImplementation(() => {});

    await runInDurableObject(theHousehold(), async (_, { storage }) => {
      storage.sql.exec("INSERT INTO household_jobs (name) VALUES ('flaky')");
      const flaky = () => {
        tries += 1;
        if (tries === 1) throw new Error("Not this time");
      };
      runJobs(storage, { flaky });
      runJobs(storage, { flaky });
      runJobs(storage, { flaky });
    });

    expect(tries).toBe(2);
  });
});
