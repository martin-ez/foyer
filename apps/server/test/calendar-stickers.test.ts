import { reset, runInDurableObject } from "cloudflare:test";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  a2Landscape,
  a4Portrait,
  type Box,
  type CalendarPageKind,
  calendarLayout,
  calendarPageId,
  calendarPageKinds,
  calendarStickerSize,
  encodeSamples,
  heightOfTime,
  inStrip,
  newId,
  spacePageId,
  spotInDay,
  strokeBounds,
  timelineOf,
} from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { Sticker } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { type ChangeResult, type Row, RowKind } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { placeAllCalendarStickers } from "../src/calendar-stickers";
import { fakeGoogle } from "../src/fake-google";
import { theHousehold } from "../src/household";
import { runJobs } from "../src/migrations";
import { connectGoogle, work } from "./calendar-helpers";
import {
  type ChangeInit,
  Device,
  idOf,
  itemCreate,
  itemSetDate,
  itemSetRepeat,
  itemSetTime,
  pageCreate,
  signIn,
  stickerMove,
  stickerPlace,
  strokeAdd,
  strokeErase,
  taskTick,
  taskUntick,
} from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";
const pageKinds = { month: PageKind.MONTH, week: PageKind.WEEK, day: PageKind.DAY };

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

type Known = { stickers: Map<string, Sticker>; items: Set<string>; spaces: Map<string, SpaceKind> };

async function knownBy(device: Device): Promise<Known> {
  const rows: Row[] = (await device.catchUp()).flatMap(({ rows }) => rows);
  const known: Known = { stickers: new Map(), items: new Set(), spaces: new Map() };
  for (const { row } of rows) {
    if (row.case === "sticker") known.stickers.set(row.value.id, row.value);
    if (row.case === "item") known.items.add(row.value.id);
    if (row.case === "space") known.spaces.set(row.value.id, row.value.kind);
    if (row.case === "deleted" && row.value.kind === RowKind.STICKER) {
      known.stickers.delete(row.value.id);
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

function onDay(date: string) {
  return calendarPageKinds.map((kind) => `${calendarPageId(kind, date)} ${date}`).sort();
}

function sizeOf(kind: CalendarPageKind) {
  return kind === "day" ? a4Portrait : a2Landscape;
}

function calendarPage(kind: CalendarPageKind, date: string): ChangeInit {
  const pageId = calendarPageId(kind, date);
  return pageCreate({ pageId, kind: pageKinds[kind], ...sizeOf(kind) });
}

function newTask(spaceId: string, date = "") {
  const task = itemCreate({ spaceId, date });
  const pageId = spacePageId(spaceId, 1);
  const changes = [
    pageCreate({ pageId, kind: PageKind.SPACE, spaceId, number: 1, ...a4Portrait }),
    task,
    stickerPlace({ pageId, itemId: idOf(task) }),
  ];
  return { itemId: idOf(task), changes };
}

function stickersOnDay(itemId: string, date: string, kind = 1): ChangeInit[] {
  return calendarPageKinds.flatMap((pageKind) => [
    calendarPage(pageKind, date),
    stickerPlace({
      pageId: calendarPageId(pageKind, date),
      itemId,
      kind,
      occurrence: date,
      ...spotInDay(calendarPageId(pageKind, date), sizeOf(pageKind), date, []),
    }),
  ]);
}

const dayTimeline = timelineOf("day:2026-11-17", a4Portrait);

function heightAt(minutes: number): number {
  if (!dayTimeline) throw new Error("A day page has a timeline.");
  return heightOfTime(dayTimeline, minutes);
}

function onDayPage(stickers: Sticker[]): Sticker | undefined {
  return stickers.find(({ pageId }) => pageId.startsWith("day:"));
}

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

describe("stickers on calendar pages", () => {
  it("places a sticker on a day, which every member receives, even one who can't see its item", async () => {
    const alexs = await connect(alex);
    const sams = await connect(sam);
    const personal = await spaceOf(alexs.device, SpaceKind.PERSONAL);
    const task = newTask(personal, "2026-11-17");

    const placed = stickersOnDay(task.itemId, "2026-11-17");
    const committed = await alexs.device.push(...task.changes, ...placed);

    expect(committed.results.map(resultOf).every(({ committed }) => committed)).toBe(true);
    const seen = await knownBy(sams.device);
    expect(seen.items.has(task.itemId)).toBe(false);
    const stickers = [...seen.stickers.values()].filter(({ itemId }) => itemId === task.itemId);
    expect(daysOf(stickers)).toEqual(onDay("2026-11-17"));
    expect(stickers.every(({ placedBy }) => placedBy === alexs.memberId)).toBe(true);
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
  ])("refuses a sticker on a calendar page %s", async (_, change, reason) => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox);
    await device.push(...task.changes, calendarPage("month", "2026-11-17"));

    const pageId = calendarPageId("month", "2026-11-17");
    const committed = await device.push(stickerPlace({ pageId, itemId: task.itemId, ...change }));

    expect(resultOf(committed.results[0])).toEqual({ refused: reason });
  });

  it("moves a sticker to another day of its page, or within its day keeping its day", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox, "2026-11-17");
    const placed = stickersOnDay(task.itemId, "2026-11-17");
    await device.push(...task.changes, ...placed);
    const monthSticker = idOf(placed[1] as ChangeInit);

    await device.push(
      stickerMove(monthSticker, 800, 600, {}, "2026-11-19"),
      itemSetDate(task.itemId, "2026-11-19"),
    );
    await device.push(stickerMove(monthSticker, 820, 610));

    const month = (await calendarStickers(device, task.itemId)).find(
      ({ id }) => id === monthSticker,
    );
    expect(month).toMatchObject({ x: 820, y: 610, occurrence: "2026-11-19" });
  });

  it.each([
    ["to a day its page doesn't show", "2026-12-01", "A sticker must be on a day its page shows."],
  ])("refuses moving a sticker %s", async (_, occurrence, reason) => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox, "2026-11-17");
    const placed = stickersOnDay(task.itemId, "2026-11-17");
    await device.push(...task.changes, ...placed);

    const committed = await device.push(
      stickerMove(idOf(placed[1] as ChangeInit), 10, 10, {}, occurrence),
    );

    expect(resultOf(committed.results[0])).toEqual({ refused: reason });
  });

  it("refuses a day for a sticker that isn't on a calendar page", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox);
    await device.push(...task.changes);

    const onSpacePage = idOf(task.changes[2] as ChangeInit);
    const committed = await device.push(stickerMove(onSpacePage, 36, 90, {}, "2026-11-17"));

    expect(resultOf(committed.results[0])).toEqual({
      refused: "Only a sticker on a calendar page is on a day.",
    });
  });
});

describe("keeping an item's calendar stickers on its day", () => {
  it("places a dated task on its month, week and day pages when the device didn't", async () => {
    const alexs = await connect(alex);
    const sams = await connect(sam);
    const inbox = await spaceOf(alexs.device, SpaceKind.INBOX);
    const task = newTask(inbox, "2026-11-17");

    await alexs.device.push(...task.changes);

    const stickers = await calendarStickers(sams.device, task.itemId);
    expect(daysOf(stickers)).toEqual(onDay("2026-11-17"));
    expect(stickers.every(({ placedBy }) => placedBy === alexs.memberId)).toBe(true);
    const month = stickers.find(({ pageId }) => pageId === "month:2026-11");
    expect(month).toMatchObject(spotInDay("month:2026-11", a2Landscape, "2026-11-17", []));
  });

  it("adds nothing when the device placed them itself, in the same push", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox, "2026-11-17");
    const placed = stickersOnDay(task.itemId, "2026-11-17");

    await device.push(...task.changes, ...placed);

    const ids = (await calendarStickers(device, task.itemId)).map(({ id }) => id).sort();
    const placedIds = placed.filter((_, index) => index % 2 === 1).map(idOf);
    expect(ids).toEqual(placedIds.sort());
  });

  it("moves them to a new date, and removes them when the date is cleared", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox, "2026-11-17");
    await device.push(...task.changes);
    const before = await calendarStickers(device, task.itemId);

    await device.push(itemSetDate(task.itemId, "2026-11-19"));
    const after = await calendarStickers(device, task.itemId);

    expect(daysOf(after)).toEqual(onDay("2026-11-19"));
    const kept = (pageId: string) => after.find((each) => each.pageId === pageId)?.id;
    expect(kept("month:2026-11")).toBe(before.find(({ pageId }) => pageId === "month:2026-11")?.id);
    expect(kept("week:2026-11-16")).toBe(
      before.find(({ pageId }) => pageId === "week:2026-11-16")?.id,
    );

    await device.push(itemSetDate(task.itemId, ""));

    expect(await calendarStickers(device, task.itemId)).toEqual([]);
  });

  it("puts a sticker moved to another day back on its item's day", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox, "2026-11-17");
    const placed = stickersOnDay(task.itemId, "2026-11-17");
    await device.push(...task.changes, ...placed);
    const monthSticker = idOf(placed[1] as ChangeInit);

    await device.push(stickerMove(monthSticker, 900, 700, {}, "2026-11-20"));

    const month = (await calendarStickers(device, task.itemId)).find(
      ({ id }) => id === monthSticker,
    );
    expect(month?.occurrence).toBe("2026-11-17");
  });

  it("places new tasks below the ones already on their day, on each of its pages", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const first = newTask(inbox, "2026-11-17");
    const second = itemCreate({ spaceId: inbox, date: "2026-11-17" });
    await device.push(...first.changes);

    await device.push(second);

    const firsts = await calendarStickers(device, first.itemId);
    const seconds = await calendarStickers(device, idOf(second));
    for (const kind of calendarPageKinds) {
      const pageId = calendarPageId(kind, "2026-11-17");
      const firstOnPage = firsts.find((sticker) => sticker.pageId === pageId);
      const secondOnPage = seconds.find((sticker) => sticker.pageId === pageId);
      expect(secondOnPage?.y, kind).toBeGreaterThan(firstOnPage?.y ?? Number.POSITIVE_INFINITY);
    }
  });

  it("places new tasks pushed together on a day with no pages yet, one below another", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const tasks = [1, 2, 3].map(() => itemCreate({ spaceId: inbox, date: "2026-11-17" }));

    await device.push(...tasks);

    const placed: Sticker[][] = [];
    for (const task of tasks) placed.push(await calendarStickers(device, idOf(task)));
    for (const stickers of placed) expect(daysOf(stickers)).toEqual(onDay("2026-11-17"));
    for (const kind of calendarPageKinds) {
      const pageId = calendarPageId(kind, "2026-11-17");
      const ys = placed.map((stickers) => stickers.find((each) => each.pageId === pageId)?.y);
      expect(ys, kind).toEqual([...ys].sort((a, b) => (a ?? 0) - (b ?? 0)));
      expect(new Set(ys).size, kind).toBe(3);
    }
  });

  it("keeps a repeating task's ticked day, places it on its next date, and unticking removes it", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox, "2026-11-17");
    await device.push(...task.changes, itemSetRepeat(task.itemId, "FREQ=WEEKLY;BYDAY=TU"));

    await device.push(
      taskTick({ itemId: task.itemId, occurrence: "2026-11-17", nextDate: "2026-11-24" }),
    );

    expect(daysOf(await calendarStickers(device, task.itemId))).toEqual(
      [...onDay("2026-11-17"), ...onDay("2026-11-24")].sort(),
    );

    await device.push(taskUntick({ itemId: task.itemId, occurrence: "2026-11-17" }));

    expect(daysOf(await calendarStickers(device, task.itemId))).toEqual(onDay("2026-11-17"));
  });
});

describe("placing calendar stickers around ink", () => {
  const date = "2026-11-17";

  function stickerArea(kind: CalendarPageKind): Box {
    const pageId = calendarPageId(kind, date);
    const area = calendarLayout(pageId, sizeOf(kind))?.days.find((day) => day.date === date);
    if (!area) throw new Error(`${date} isn't on ${pageId}`);
    return area.stickers;
  }

  function strokeAcross(kind: CalendarPageKind, box: Box) {
    const samples = encodeSamples({
      x: [box.x, box.x + box.width],
      y: [box.y, box.y + box.height],
      time: [0, 40],
    });
    const change = strokeAdd({ pageId: calendarPageId(kind, date), samples, size: 2 });
    return { change, bounds: strokeBounds({ size: 2, samples }) };
  }

  function covers(sticker: { x: number; y: number }, ink: Box) {
    const { width, height } = calendarStickerSize;
    return (
      sticker.x < ink.x + ink.width &&
      ink.x < sticker.x + width &&
      sticker.y < ink.y + ink.height &&
      ink.y < sticker.y + height
    );
  }

  function scribbleAtTheTop(kind: CalendarPageKind) {
    const area = stickerArea(kind);
    return strokeAcross(kind, { x: area.x + 20, y: area.y + 10, width: 120, height: 40 });
  }

  it("places a new task below the scribbles at the top of its day, on each of its pages", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const scribbles = calendarPageKinds.map(scribbleAtTheTop);
    await device.push(
      ...calendarPageKinds.map((kind) => calendarPage(kind, date)),
      ...scribbles.map(({ change }) => change),
    );
    const task = itemCreate({ spaceId: inbox, date });

    await device.push(task);

    const stickers = await calendarStickers(device, idOf(task));
    calendarPageKinds.forEach((kind, index) => {
      const pageId = calendarPageId(kind, date);
      const ink = scribbles[index]?.bounds;
      const placed = stickers.find((sticker) => sticker.pageId === pageId);
      expect(placed, kind).toMatchObject(spotInDay(pageId, sizeOf(kind), date, [], ink && [ink]));
      expect(placed && ink && covers(placed, ink), kind).toBe(false);
    });
  });

  it("places a new task as without ink when ink fills its day", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const filled = calendarPageKinds.map((kind) => strokeAcross(kind, stickerArea(kind)).change);
    await device.push(...calendarPageKinds.map((kind) => calendarPage(kind, date)), ...filled);
    const task = itemCreate({ spaceId: inbox, date });

    await device.push(task);

    const stickers = await calendarStickers(device, idOf(task));
    for (const kind of calendarPageKinds) {
      const pageId = calendarPageId(kind, date);
      const placed = stickers.find((sticker) => sticker.pageId === pageId);
      expect(placed, kind).toMatchObject(spotInDay(pageId, sizeOf(kind), date, []));
    }
  });

  it("places a new task over ink that was erased", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const scribbles = calendarPageKinds.map(scribbleAtTheTop);
    await device.push(
      ...calendarPageKinds.map((kind) => calendarPage(kind, date)),
      ...scribbles.map(({ change }) => change),
    );
    await device.push(strokeErase(scribbles.map(({ change }) => idOf(change))));
    const task = itemCreate({ spaceId: inbox, date });

    await device.push(task);

    const stickers = await calendarStickers(device, idOf(task));
    for (const kind of calendarPageKinds) {
      const pageId = calendarPageId(kind, date);
      const placed = stickers.find((sticker) => sticker.pageId === pageId);
      expect(placed, kind).toMatchObject(spotInDay(pageId, sizeOf(kind), date, []));
    }
  });
});

describe("stickers on a day page's timeline", () => {
  it("moves a task's day page sticker to its time, and to the strip when it's cleared", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox, "2026-11-17");
    await device.push(...task.changes);
    const before = await calendarStickers(device, task.itemId);

    await device.push(itemSetTime(task.itemId, "19:30"));
    const timed = await calendarStickers(device, task.itemId);
    await device.push(itemSetTime(task.itemId, ""));
    const cleared = await calendarStickers(device, task.itemId);

    expect(dayTimeline && inStrip(dayTimeline, onDayPage(before)?.y ?? 0)).toBe(true);
    expect(onDayPage(timed)).toMatchObject({ x: dayTimeline?.left, y: heightAt(19 * 60 + 30) });
    expect(dayTimeline && inStrip(dayTimeline, onDayPage(cleared)?.y ?? 0)).toBe(true);
    const elsewhere = (stickers: Sticker[]) =>
      stickers.filter(({ pageId }) => !pageId.startsWith("day:")).map(({ id, x, y }) => [id, x, y]);
    expect(elsewhere(timed)).toEqual(elsewhere(before));
  });

  it("moves a task's day page sticker beside one already at its time", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const first = newTask(inbox, "2026-11-17");
    const second = newTask(inbox, "2026-11-17");
    await device.push(...first.changes, ...second.changes, itemSetTime(first.itemId, "09:00"));

    await device.push(itemSetTime(second.itemId, "09:00"));

    const firstOnDay = onDayPage(await calendarStickers(device, first.itemId));
    const secondOnDay = onDayPage(await calendarStickers(device, second.itemId));
    expect(firstOnDay).toMatchObject({ x: dayTimeline?.left, y: heightAt(9 * 60) });
    expect(secondOnDay?.y).toBe(heightAt(9 * 60));
    expect(secondOnDay?.x).toBeGreaterThan(firstOnDay?.x ?? Number.POSITIVE_INFINITY);
  });

  it("leaves a task's sticker where its device dropped it at its time", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const task = newTask(inbox, "2026-11-17");
    const placed = stickersOnDay(task.itemId, "2026-11-17");
    await device.push(...task.changes, ...placed);
    const daySticker = idOf(placed[5] as ChangeInit);

    await device.push(
      stickerMove(daySticker, 320, heightAt(9 * 60 + 15)),
      itemSetTime(task.itemId, "09:15"),
    );

    expect(onDayPage(await calendarStickers(device, task.itemId))).toMatchObject({
      id: daySticker,
      x: 320,
      y: heightAt(9 * 60 + 15),
    });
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

  function eventAt(spaceId: string, startsAt: string, endsAt: string) {
    return itemCreate({
      spaceId,
      kind: ItemKind.EVENT,
      title: "Dinner",
      startsAt: timestampFromMs(Date.parse(startsAt)),
      endsAt: timestampFromMs(Date.parse(endsAt)),
    });
  }

  it("puts an event's day page sticker at the time it starts in its calendar's time zone", async () => {
    const { device, personal } = await withCalendar("Europe/Madrid");
    const event = eventAt(personal, "2026-11-20T08:00:00Z", "2026-11-20T09:30:00Z");

    await device.push(event);

    const daySticker = onDayPage(await calendarStickers(device, idOf(event)));
    expect(daySticker).toMatchObject({ pageId: "day:2026-11-20", y: heightAt(9 * 60) });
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

    expect(daysOf(await calendarStickers(device, idOf(event)))).toEqual(onDay("2026-11-21"));
  });

  it("moves an event's stickers that a device placed on another day to its own", async () => {
    const { device, personal } = await withCalendar("Asia/Tokyo");
    const event = eventAt(personal, "2026-11-20T19:00:00Z", "2026-11-20T21:00:00Z");

    await device.push(event, ...stickersOnDay(idOf(event), "2026-11-20", 2));

    expect(daysOf(await calendarStickers(device, idOf(event)))).toEqual(onDay("2026-11-21"));
  });

  it("moves an event's stickers when its calendar's time zone puts it on another day", async () => {
    const { device, personal } = await withCalendar("America/Santo_Domingo");
    const event = eventAt(personal, "2026-11-21T03:30:00Z", "2026-11-21T05:30:00Z");
    await device.push(event);
    const before = daysOf(await calendarStickers(device, idOf(event)));

    for (const [, calendar] of fakeGoogle.calendars) calendar.timeZone = "Europe/Madrid";
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60_000 });
    await work();

    expect(before).toEqual(onDay("2026-11-20"));
    expect(daysOf(await calendarStickers(device, idOf(event)))).toEqual(onDay("2026-11-21"));
  });

  it("puts an event's stickers back on its day when Google refuses a change to its time", async () => {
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

    expect(moved).toEqual(onDay("2026-11-23"));
    expect(daysOf(await calendarStickers(device, idOf(event)))).toEqual(onDay("2026-11-20"));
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

    expect(daysOf(await calendarStickers(device, itemId))).toEqual(onDay("2026-11-24"));

    fakeGoogle.changeEvent(calendarId, added.id, {
      start: { date: "2026-11-26" },
      end: { date: "2026-11-27" },
    });
    vi.setSystemTime(Date.now() + 60_000);
    await work();

    expect(daysOf(await calendarStickers(device, itemId))).toEqual(onDay("2026-11-26"));
  });
});

describe("items dated before calendar stickers", () => {
  it("get their stickers once the household starts on the new storage", async () => {
    const { memberId } = await signIn(alex);
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const itemId = newId();

    await runInDurableObject(theHousehold(), async (_, { storage }) => {
      const { sql } = storage;
      sql.exec(
        `INSERT INTO items (id, kind, space_id, title, description, date, created_by, created_at,
           seq, space_at, space_change_id, title_at, title_change_id, description_at,
           description_change_id, date_at, date_change_id)
         VALUES (?, 'task', ?, 'Water the plants', '', '2026-11-17', ?, 0, 1, 0, '', 0, '', 0, '',
           0, '')`,
        itemId,
        inbox,
        memberId,
      );
      sql.exec("INSERT INTO household_jobs (name) VALUES ('place calendar stickers')");
      runJobs(storage, { "place calendar stickers": placeAllCalendarStickers });
    });

    const stickers = await calendarStickers(device, itemId);
    expect(daysOf(stickers)).toEqual(onDay("2026-11-17"));
    expect(stickers.every(({ placedBy }) => placedBy === memberId)).toBe(true);
  });

  it("move their day page stickers to their times once the household starts on the new storage", async () => {
    const { device } = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const timed = newTask(inbox, "2026-11-17");
    const untimed = newTask(inbox, "2026-11-17");
    await device.push(...timed.changes, ...untimed.changes, itemSetTime(timed.itemId, "09:00"));
    const before = await calendarStickers(device, timed.itemId);

    await runInDurableObject(theHousehold(), async (_, { storage }) => {
      storage.sql.exec("UPDATE stickers SET y = 600 WHERE page_id = 'day:2026-11-17'");
      storage.sql.exec("INSERT INTO household_jobs (name) VALUES ('place calendar stickers')");
      runJobs(storage, { "place calendar stickers": placeAllCalendarStickers });
    });

    const timedSticker = onDayPage(await calendarStickers(device, timed.itemId));
    const untimedSticker = onDayPage(await calendarStickers(device, untimed.itemId));
    expect(timedSticker).toMatchObject({ id: onDayPage(before)?.id, y: heightAt(9 * 60) });
    expect(dayTimeline && inStrip(dayTimeline, untimedSticker?.y ?? 600)).toBe(true);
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
