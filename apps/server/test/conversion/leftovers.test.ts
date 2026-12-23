import { reset } from "cloudflare:test";
import { a4Portrait, dayColumn, dayPageId, dayTimeline, heightOfTime } from "@foyer/shared";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../../src/fake-google";
import { calendars, connectGoogle } from "../calendar-helpers";
import { join, theStore } from "../documents/device";
import { allScopes, work } from "../documents/google";
import {
  itemCreate,
  itemSetDate,
  itemSetParent,
  itemSetRepeat,
  itemSetTime,
  listLineCreate,
  pageCreate,
  stickerPlace,
  taskTick,
} from "../sync-device";
import {
  change,
  convert,
  make,
  makeNote,
  makeSpace,
  moveIn,
  moveOut,
  noticed,
  openNewApp,
  putPicture,
  reportFor,
  tamperWithTodays,
} from "./home";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-11-21T12:00:00Z") });
});

afterEach(async () => {
  moveOut();
  vi.useRealTimers();
  fakeGoogle.reset();
  await reset();
});

describe("converting what today's app leaves behind", () => {
  it("makes a task's old description its document's first lines, and lists the task", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const task = await make(alex, itemCreate({ spaceId: garden, title: "Prune the roses" }));
    const line = await make(
      alex,
      listLineCreate({ spaceId: garden, parentId: task, markdown: "Before March" }),
    );
    await tamperWithTodays(
      "UPDATE items SET description = ? WHERE id = ?",
      "Use the *sharp* shears\n\nThey're in the shed",
      task,
    );

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    const words = device.rowsOf(task).map((id) => device.lines.get(id)?.text);
    expect(words).toEqual(["Use the \\*sharp\\* shears", "They're in the shed", "Before March"]);
    expect(device.rowsOf(task).at(-1)).toBe(line);
    expect(await noticed(alex, "old description")).toEqual(["Prune the roses"]);
  });

  it("keeps the place and caption of a picture that never arrived, and lists it", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const { noteId, pageId } = await makeNote(alex, garden, "Album");
    const { stickerId, imageId } = await putPicture(alex, pageId, { caption: "The shed" });
    await tamperWithTodays("DELETE FROM image_files WHERE id = ?", imageId);

    expect(await convert()).toEqual([]);

    expect((await openNewApp(alex)).rowsOf(noteId)).toEqual([stickerId]);
    expect(await noticed(alex, "missing picture")).toEqual(["The shed"]);
  });

  it("leaves out the stickers on calendar pages, whose items have their own dates", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const task = await make(alex, itemCreate({ spaceId: garden, date: "2026-11-21" }));
    const pageId = dayPageId("2026-11-21");
    await change(alex, pageCreate({ pageId, kind: PageKind.DAY, ...a4Portrait }));
    await change(alex, itemSetTime(task, "09:00"));
    const y = Math.round(heightOfTime(dayTimeline(a4Portrait), 9 * 60) * 100) / 100;
    const at = { x: dayColumn.left, y, occurrence: "2026-11-21" };
    await change(alex, stickerPlace({ pageId, itemId: task, ...at }));

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.lines.size).toBe(0);
    expect(device.items.get(task)?.when?.starts).toBe("2026-11-21T09:00");
    expect((await reportFor(alex)).counts).toContainEqual(
      expect.objectContaining({ was: "sticker", fate: "left out", count: 1 }),
    );
  });

  it("doesn't tick a subtask for an old tick, from when it repeated on its own", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const bins = await make(alex, itemCreate({ spaceId: garden, date: "2026-11-17" }));
    await change(alex, itemSetRepeat(bins, "FREQ=WEEKLY;BYDAY=TU"));
    const sack = await make(alex, itemCreate({ spaceId: garden, date: "2026-11-17" }));
    await change(alex, itemSetRepeat(sack, "FREQ=WEEKLY;BYDAY=TU"));
    await change(
      alex,
      taskTick({ itemId: sack, occurrence: "2026-11-17", nextDate: "2026-11-24" }),
    );
    await change(alex, itemSetRepeat(sack, ""), itemSetDate(sack, ""), itemSetParent(sack, bins));

    expect(await convert()).toEqual([]);

    expect((await openNewApp(alex)).ticks.size).toBe(0);
  });

  it("lists the other calendars each person chose to see, only for them", async () => {
    const alex = await moveIn("member@example.com");
    const sam = await moveIn("housemate@example.com");
    const party = fakeGoogle.addOtherCalendar("dev:member@example.com", "Surprise party");
    await connectGoogle(alex.token, { otherCalendars: true });
    await calendars(alex.token).showGoogleCalendar(party);

    expect(await convert()).toEqual([]);

    expect(await noticed(alex, "other calendar")).toEqual(["Surprise party"]);
    expect(JSON.stringify(await reportFor(sam))).not.toContain("Surprise party");
  });

  it("turns off Google Calendar in the new app, and takes away the calendar it made", async () => {
    vi.setSystemTime(Date.UTC(2054, 11, 22, 9));
    const alex = await moveIn("member@example.com");
    await join("Alex", alex.memberId);
    await theStore().allowGoogleCalendar(true);
    const subject = "dev:member@example.com";
    const connected = await theStore().connectGoogle(alex.memberId, {
      subject,
      code: fakeGoogle.codeFor(subject, allScopes),
      codeVerifier: "verifier",
      redirectUri: "https://foyer.test/auth/google/callback",
      timeZone: "Europe/Madrid",
    });
    expect(connected).toBe("connected");
    await work();
    expect(fakeGoogle.calendarsOf(subject)).toHaveLength(1);

    expect(await convert()).toEqual([]);
    await work();

    expect(await theStore().allowsGoogleCalendar()).toBe(false);
    expect((await openNewApp(alex)).googleConnections.size).toBe(0);
    expect(fakeGoogle.calendarsOf(subject)).toEqual([]);
  });

  it("keeps what's in an archived space, archived", async () => {
    const alex = await moveIn("member@example.com");
    const old = await makeSpace(alex, "Old flat");
    const task = await make(alex, itemCreate({ spaceId: old, title: "Return the keys" }));
    await tamperWithTodays("UPDATE spaces SET archived = 1 WHERE id = ?", old);

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.items.get(old)?.space?.archived).toBe(true);
    expect(device.rowsOf(old)).toEqual([task]);
  });
});
