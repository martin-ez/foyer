import { reset } from "cloudflare:test";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FakeEvent, type FakeEventFields, fakeGoogle } from "../../src/fake-google";
import { connectGoogle, work } from "../calendar-helpers";
import {
  itemCreate,
  itemSetDescription,
  itemSetParent,
  itemSetTitle,
  listLineCreate,
  madeAt,
  stickerPlace,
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
  type Person,
  tamper,
  tamperWithTodays,
} from "./home";

const madrid = "Europe/Madrid";
const email = "member@example.com";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-11-21T12:00:00Z") });
});

afterEach(async () => {
  moveOut();
  vi.useRealTimers();
  fakeGoogle.reset();
  await reset();
});

async function connected(): Promise<{ alex: Person; garden: string; calendar: string }> {
  const alex = await moveIn(email);
  const garden = await makeSpace(alex, "Garden");
  await connectGoogle(alex.token, { timeZone: madrid });
  await work();
  const found = [...fakeGoogle.calendars].find(([, { name }]) => name.includes("Garden"));
  if (!found) throw new Error("The fake Google has no calendar for Garden.");
  return { alex, garden, calendar: found[0] };
}

const swimming: FakeEventFields = {
  summary: "Swimming",
  start: { dateTime: "2026-10-06T18:00:00+02:00", timeZone: madrid },
  end: { dateTime: "2026-10-06T19:00:00+02:00", timeZone: madrid },
  recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TU"],
};

async function added(calendar: string, fields: FakeEventFields): Promise<FakeEvent> {
  const event = fakeGoogle.addEvent(calendar, fields);
  await readFromGoogle();
  return event;
}

async function readFromGoogle(): Promise<void> {
  vi.setSystemTime(Date.now() + 10 * 60_000);
  await work();
}

async function eventsNamed(person: Person, title: string) {
  const rows = (await person.device.catchUp()).flatMap(({ rows }) => rows);
  const events = new Map(
    rows.flatMap(({ row }) =>
      row.case === "item" && row.value.kind === ItemKind.EVENT ? [[row.value.id, row.value]] : [],
    ),
  );
  return [...events.values()]
    .filter((event) => event.title === title)
    .sort((a, b) => Number((a.startsAt?.seconds ?? 0n) - (b.startsAt?.seconds ?? 0n)));
}

describe("converting events", () => {
  it("keeps when each event is, in its calendar's time zone, off its space's page", async () => {
    const { alex, garden } = await connected();
    const dinner = await make(
      alex,
      itemCreate({
        ...{ kind: ItemKind.EVENT, spaceId: garden, title: "Dinner" },
        startsAt: madeAt(Date.parse("2026-11-25T20:00:00Z")),
        endsAt: madeAt(Date.parse("2026-11-25T22:30:00Z")),
      }),
    );
    const trip = await make(
      alex,
      itemCreate({
        ...{ kind: ItemKind.EVENT, spaceId: garden, title: "Trip" },
        ...{ startsOn: "2026-12-04", endsOn: "2026-12-08" },
      }),
    );
    const oneDay = await make(
      alex,
      itemCreate({
        ...{ kind: ItemKind.EVENT, spaceId: garden, title: "Holiday" },
        ...{ startsOn: "2026-12-25", endsOn: "2026-12-25" },
      }),
    );

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.items.get(dinner)?.when).toMatchObject({
      ...{ starts: "2026-11-25T21:00", ends: "2026-11-25T23:30", timeZone: madrid },
    });
    expect(device.items.get(trip)?.when).toMatchObject({
      ...{ starts: "2026-12-04", ends: "2026-12-08", timeZone: "" },
    });
    expect(device.items.get(oneDay)?.when).toMatchObject({ starts: "2026-12-25", ends: "" });
    expect(device.rowsOf(garden)).toEqual([]);
    expect(device.items.get(dinner)?.parentId).toBe(garden);
  });

  it("copies words written in Foyer into the document, and keeps Google's over it", async () => {
    const { alex, garden, calendar } = await connected();
    const written = await make(
      alex,
      itemCreate({
        ...{ kind: ItemKind.EVENT, spaceId: garden, title: "Dinner" },
        ...{ startsOn: "2026-12-04", endsOn: "2026-12-04" },
      }),
    );
    await change(alex, itemSetDescription(written, "Bring *wine*\n\nAnd bread"));
    await work();
    await added(calendar, {
      summary: "Concert",
      description: "Doors at 8",
      start: { date: "2026-12-05" },
      end: { date: "2026-12-06" },
    });
    const [concert] = await eventsNamed(alex, "Concert");
    const note = await make(
      alex,
      listLineCreate({ spaceId: garden, parentId: written, markdown: "Ask Sam" }),
    );

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    const lines = device.rowsOf(written);
    expect(lines.map((id) => device.lines.get(id)?.text)).toEqual([
      "Bring \\*wine\\*",
      "And bread",
      "Ask Sam",
    ]);
    expect(lines.at(-1)).toBe(note);
    expect(device.items.get(written)?.googleDescription).toBe("");
    expect(device.rowsOf(concert?.id ?? "")).toEqual([]);
    expect(device.items.get(concert?.id ?? "")?.googleDescription).toBe("Doors at 8");
  });

  it("keeps as much of what Google says of an event as Google takes back", async () => {
    const { alex, calendar } = await connected();
    await added(calendar, {
      summary: "Concert",
      description: "a".repeat(9000),
      start: { date: "2026-12-05" },
      end: { date: "2026-12-06" },
    });
    const [concert] = await eventsNamed(alex, "Concert");

    expect(await convert()).toEqual([]);

    const { items } = await openNewApp(alex);
    expect(items.get(concert?.id ?? "")?.googleDescription).toBe("a".repeat(8192));
  });

  it("finds what Google says of an event missing or different", async () => {
    const { alex, calendar } = await connected();
    await added(calendar, {
      summary: "Concert",
      description: "Doors at 8",
      start: { date: "2026-12-05" },
      end: { date: "2026-12-06" },
    });
    const [concert] = await eventsNamed(alex, "Concert");
    const says = (words: string) => () =>
      tamper("UPDATE items SET google_description = ? WHERE id = ?", words, concert?.id ?? "");

    expect(await convert({ before: { checks: says("") } })).toEqual(["The words match"]);
    expect(await convert({ before: { checks: says("Doors") } })).toEqual(["The words match"]);
  });
});

describe("converting repeating events", () => {
  it("makes one item of its dates, at the same times across a clock change", async () => {
    const { alex, garden, calendar } = await connected();
    await added(calendar, swimming);
    const dates = await eventsNamed(alex, "Swimming");
    expect(dates.length).toBeGreaterThan(50);

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    const found = [...device.items.values()].filter(({ title }) => title === "Swimming");
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      ...{ id: dates[0]?.seriesId, spaceId: garden, position: "", task: false },
      when: { starts: "2026-10-06T18:00", ends: "2026-10-06T19:00", timeZone: madrid },
      repeat: "FREQ=WEEKLY;BYDAY=TU",
    });
    expect(device.occurrences.size).toBe(0);
  });

  it("records a date that was moved or cancelled on its one item", async () => {
    const { alex, calendar } = await connected();
    const series = await added(calendar, swimming);
    fakeGoogle.changeEvent(calendar, `${series.id}_20261201T170000Z`, {
      start: { dateTime: "2026-12-02T10:00:00+01:00" },
      end: { dateTime: "2026-12-02T11:00:00+01:00" },
    });
    fakeGoogle.removeEvent(calendar, `${series.id}_20261208T170000Z`);
    await readFromGoogle();

    expect(await convert()).toEqual([]);

    const { items, occurrences } = await openNewApp(alex);
    expect([...items.values()].filter(({ title }) => title === "Swimming")).toHaveLength(1);
    expect([...occurrences.values()]).toMatchObject([
      {
        occurrence: "2026-12-01",
        skipped: false,
        when: { starts: "2026-12-02T10:00", ends: "2026-12-02T11:00", timeZone: madrid },
      },
      { occurrence: "2026-12-08", skipped: true },
    ]);
  });

  it("keeps a date of its own when it was renamed, written in, holds something or is linked", async () => {
    const { alex, garden, calendar } = await connected();
    await added(calendar, swimming);
    const [first, second, third, fourth] = (await eventsNamed(alex, "Swimming")).slice(-4);
    const ids = [first, second, third, fourth].map((event) => event?.id ?? "");
    const [renamed = "", written = "", holding = "", linked = ""] = ids;
    await change(alex, itemSetTitle(renamed, "Swimming gala"));
    await change(alex, listLineCreate({ spaceId: garden, parentId: written, markdown: "Goggles" }));
    const task = await make(alex, itemCreate({ spaceId: garden, title: "Pack a towel" }));
    await change(alex, itemSetParent(task, holding));
    const { pageId } = await makeNote(alex, garden, "Plans");
    await change(alex, stickerPlace({ pageId, itemId: linked, kind: StickerKind.EVENT }));

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    const series = first?.seriesId ?? "";
    for (const id of ids) {
      expect(device.items.get(id)).toMatchObject({ seriesId: series, repeat: "" });
      const { occurrence = "" } = device.items.get(id) ?? {};
      expect(device.occurrences.get(`${series} ${occurrence}`)?.skipped).toBe(true);
    }
    expect(device.items.get(renamed)?.title).toBe("Swimming gala");
    expect(device.rowsOf(garden)).toContain(holding);
    expect(device.rowsOf(garden)).not.toContain(linked);
  });

  it("keeps what Google says of a series, and of a date with words of its own", async () => {
    const { alex, calendar } = await connected();
    const series = await added(calendar, { ...swimming, description: "Lane 3" });
    fakeGoogle.changeEvent(calendar, `${series.id}_20261201T170000Z`, { description: "Lane 5" });
    await readFromGoogle();

    expect(await convert()).toEqual([]);

    const { items } = await openNewApp(alex);
    const dates = [...items.values()].filter(({ title }) => title === "Swimming");
    expect(dates).toHaveLength(2);
    expect(dates.find(({ repeat }) => repeat !== "")?.googleDescription).toBe("Lane 3");
    expect(dates.find(({ occurrence }) => occurrence === "2026-12-01")?.googleDescription).toBe(
      "Lane 5",
    );
  });

  it("keeps a series as separate events, and names it, when Foyer can't repeat by its rule", async () => {
    const { alex, calendar } = await connected();
    const recurrence = ["RRULE:FREQ=WEEKLY;BYDAY=TU", "RDATE;VALUE=DATE:20261203"];
    await added(calendar, { ...swimming, recurrence });
    const dates = await eventsNamed(alex, "Swimming");

    expect(await convert()).toEqual([]);

    const { items } = await openNewApp(alex);
    for (const { id } of dates) expect(items.get(id)?.repeat).toBe("");
    expect(items.has(dates[0]?.seriesId ?? "")).toBe(false);
    expect(await noticed(alex, "series apart")).toEqual(["Swimming"]);
  });

  it("keeps a series as separate events, and names it, when Google can't be asked", async () => {
    const { alex, calendar } = await connected();
    await added(calendar, swimming);
    const dates = await eventsNamed(alex, "Swimming");
    fakeGoogle.down = true;

    expect(await convert()).toEqual([]);

    const { items } = await openNewApp(alex);
    expect(dates.every(({ id }) => items.has(id))).toBe(true);
    expect(await noticed(alex, "series apart")).toEqual(["Swimming"]);
  });

  it("keeps each series as separate events on a copy, which can't reach Google", async () => {
    const { alex, calendar } = await connected();
    await added(calendar, swimming);
    const dates = await eventsNamed(alex, "Swimming");
    await tamperWithTodays(
      "UPDATE google_connections SET refresh_token = '', access_token = NULL, access_token_expires_at = NULL",
    );

    expect(await convert()).toEqual([]);

    const { items } = await openNewApp(alex);
    expect(dates.every(({ id }) => items.has(id))).toBe(true);
    expect(await noticed(alex, "series apart")).toEqual(["Swimming"]);
  });

  it("folds in whole days, and more than one series in more calls than one run has", async () => {
    const { alex, calendar } = await connected();
    for (let index = 0; index < 25; index += 1) {
      fakeGoogle.addEvent(calendar, {
        summary: `Birthday ${index}`,
        start: { date: "2020-12-10" },
        end: { date: "2020-12-11" },
        recurrence: ["RRULE:FREQ=YEARLY"],
      });
    }
    for (let runs = 0; runs < 5; runs += 1) await readFromGoogle();

    expect(await convert()).toEqual([]);

    const { items } = await openNewApp(alex);
    const birthdays = [...items.values()].filter(({ title }) => title.startsWith("Birthday"));
    expect(birthdays).toHaveLength(25);
    expect(birthdays[0]).toMatchObject({ when: { starts: "2020-12-10", ends: "", timeZone: "" } });
  });

  it("changes nothing in Google", async () => {
    const { calendar } = await connected();
    await added(calendar, swimming);
    const before = JSON.stringify(fakeGoogle.eventsOf(calendar));

    await convert();
    await work();

    expect(JSON.stringify(fakeGoogle.eventsOf(calendar))).toBe(before);
  });
});
