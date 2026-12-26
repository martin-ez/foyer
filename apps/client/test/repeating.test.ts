import { newId, occurrencesBetween, parseRepeat } from "@foyer/shared";
import { type Item, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../src/frame/messages";
import { Paper } from "../src/writing/paper";
import { PretendDevice, today } from "./pretend-device";

const { SCHEDULE, TICK, UNSPECIFIED } = RepeatFrom;
const [thursday, march] = ["2026-12-24", "2027-03-22"];

let device: PretendDevice;
let page: Paper;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
  page = new Paper(device.home, device.home);
});
afterEach(async () => {
  device.editor.stop();
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const on = (starts: string) => ({ starts, ends: "", timeZone: "" });
const add = (
  title: string,
  values: Partial<Pick<Item, "task" | "repeat" | "repeatFrom">>,
  starts = today,
) => {
  const [id, spaceId] = [newId(), device.home];
  const at = { id, spaceId, parentId: spaceId, position: "a" };
  device.send({ case: "item", value: { ...at, title, when: on(starts), ...values } });
  return id;
};
const repeat = (rule: string, fromTick = false) => {
  const parsed = parseRepeat(rule);
  if (!parsed) throw new Error(`Foyer can't read ${rule}`);
  device.editor.setRepeat({ rule: parsed, fromTick });
};
const stored = (id: string) => {
  const { when, repeat: rule, repeatFrom } = device.found(id) ?? {};
  return [when?.starts, rule, repeatFrom];
};
const said = () => messages.shown.get()?.words;

describe("picking how something repeats", () => {
  it("makes a line an item that repeats from today", () => {
    const id = newId();
    const line = { id, parentId: device.home, position: "a", kind: LineKind.TEXT, text: "Bins" };
    device.send({ case: "line", value: line });
    device.tap(page, id);

    repeat("FREQ=WEEKLY;INTERVAL=2;BYDAY=TU");

    expect(device.found(id)).toMatchObject({ title: "Bins", task: false });
    expect(stored(id)).toEqual([today, "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU", SCHEDULE]);
  });

  it("changes how a task repeats, from its dates or from the day it's ticked", () => {
    const id = add("Water the plants", { task: true });
    device.tap(page, id);

    repeat("FREQ=DAILY;INTERVAL=3;COUNT=5", true);
    expect(stored(id)).toEqual([today, "FREQ=DAILY;INTERVAL=3;COUNT=5", TICK]);

    repeat("FREQ=MONTHLY;BYDAY=4TU;COUNT=5");
    expect(stored(id)).toEqual([today, "FREQ=MONTHLY;BYDAY=4TU;COUNT=5", SCHEDULE]);

    device.editor.setRepeat(null);
    expect(stored(id)).toEqual([today, "", UNSPECIFIED]);
  });

  it("changes when an event ends, and leaves the dates it had", () => {
    const rule = "FREQ=WEEKLY;BYDAY=TU";
    const id = add("Swimming", { repeat: rule, repeatFrom: SCHEDULE }, "2026-12-08");
    device.tap(page, id);

    repeat(`${rule};UNTIL=20270322`);
    expect(stored(id)).toEqual(["2026-12-08", `${rule};UNTIL=20270322`, SCHEDULE]);

    repeat(`${rule};COUNT=12`);
    expect(stored(id)).toEqual(["2026-12-08", `${rule};COUNT=12`, SCHEDULE]);
  });

  it("moves something to the rule's first date when its own isn't one, which Undo takes back", () => {
    const id = add("Swimming", {});
    device.tap(page, id);

    repeat("FREQ=WEEKLY;BYDAY=TH");
    expect(stored(id)).toEqual([thursday, "FREQ=WEEKLY;BYDAY=TH", SCHEDULE]);

    device.editor.takeBack();
    expect(stored(id)).toEqual([today, "", UNSPECIFIED]);
  });
});

describe("something on a day's page", () => {
  const daily = new Paper(today, today, { day: today });

  it("says where it went once its rule moved it, and goes back with how it was", () => {
    const id = add("Swimming", {});
    device.tap(daily, id);
    repeat("FREQ=WEEKLY;BYDAY=TH");

    device.editor.stop();

    expect(said()).toBe("“Swimming” is on Thu 24 Dec");
    messages.take();
    expect(stored(id)).toEqual([today, "", UNSPECIFIED]);
  });

  it("says nothing when it's still there, or when only one of its dates moved", () => {
    const rule = "FREQ=WEEKLY;BYDAY=TU";
    const id = add("Swimming", { repeat: rule, repeatFrom: SCHEDULE }, "2026-12-08");
    device.tap(daily, id);
    repeat("FREQ=WEEKLY;INTERVAL=2;BYDAY=TU");
    device.editor.stop();
    expect(said()).toBeUndefined();

    device.tap(daily, id);
    device.editor.setWhen(on(march));
    messages.drop();
    device.editor.stop();
    expect(said()).toBeUndefined();
  });
});

describe("giving something that repeats a time in its panel", () => {
  const at = (time: string, until: string, day = today) => {
    return { starts: `${day}T${time}`, ends: `${day}T${until}`, timeZone: "" };
  };
  const whens = (id: string) => {
    const span = { from: today, to: "2027-01-05", timeZone: "UTC" };
    const item = device.found(id);
    const dates = item ? occurrencesBetween(item, device.view.historyOf(id), span) : [];
    return dates.map(({ when }) => `${when.starts} ${when.ends.slice(11)}`.trim());
  };
  let bins: string;

  beforeEach(() => {
    bins = add("Bins", { task: true });
    device.tap(page, bins);
    device.editor.openPanel("date");
    repeat("FREQ=WEEKLY;BYDAY=TU");
  });

  it("gives it to all its dates, with every turn of the wheels until it closes", () => {
    device.editor.setWhen(at("20:00", "21:00"));
    expect(said()).toBe("“Bins” is now every Tuesday, 20:00");
    expect(messages.shown.get()?.offers).toEqual([]);
    device.editor.setWhen(at("20:10", "21:10"));
    device.editor.setWhen(at("20:10", "20:30"));

    expect(said()).toBe("“Bins” is now every Tuesday, 20:10");
    expect(whens(bins)).toEqual([
      "2026-12-22T20:10 20:30",
      "2026-12-29T20:10 20:30",
      "2027-01-05T20:10 20:30",
    ]);

    device.editor.setWhen(on(today));
    expect(whens(bins)).toEqual(["2026-12-22", "2026-12-29", "2027-01-05"]);
  });

  it("moves just one date to another day, and all of them keep their time", () => {
    device.editor.setWhen(at("20:00", "21:00"));
    device.editor.setWhen(at("20:00", "21:00", "2026-12-23"));

    expect(said()).toBe("“Bins” is tomorrow, 20:00, just this once");
    device.editor.setWhen(at("20:30", "21:30", "2026-12-23"));
    expect(said()).toBe("“Bins” is tomorrow, just this once, and now always at 20:30");
    expect(whens(bins)).toEqual([
      "2026-12-23T20:30 21:30",
      "2026-12-29T20:30 21:30",
      "2027-01-05T20:30 21:30",
    ]);

    messages.take();
    expect(whens(bins)).toEqual(["2026-12-23T20:30 21:30", "2026-12-30T20:30 21:30"]);
  });

  it("changes the time of one date when the panel opens again", () => {
    device.editor.setWhen(at("20:00", "21:00"));
    device.editor.closePanel();
    device.editor.openPanel("date");

    device.editor.setWhen(at("19:00", "20:00"));

    expect(said()).toBe("“Bins” is today, 19:00, just this once");
    expect(messages.shown.get()?.offers.map(({ title }) => title)).toEqual(["Move them all"]);
    expect(whens(bins)).toEqual([
      "2026-12-22T19:00 20:00",
      "2026-12-29T20:00 21:00",
      "2027-01-05T20:00 21:00",
    ]);
  });

  it("goes from all its dates with one Undo for each turn", () => {
    device.editor.setWhen(at("20:00", "21:00"));
    device.editor.setWhen(at("20:00", "20:20"));

    device.editor.takeBack();
    expect(whens(bins)[1]).toBe("2026-12-29T20:00 21:00");
    device.editor.takeBack();
    expect(whens(bins)[1]).toBe("2026-12-29");
  });
});

describe("giving one date of something that repeats another day", () => {
  it.each([
    ["", "“Swimming” is tomorrow, just this once"],
    ["2026-12-28", "“Swimming” is now tomorrow to Mon 28 Dec, just this once"],
  ])("says where it went, as the calendar does, when it ends on %j", (ends, words) => {
    device.tap(page, add("Swimming", { repeat: "FREQ=WEEKLY;BYDAY=TU", repeatFrom: SCHEDULE }));

    device.editor.setWhen({ ...on("2026-12-23"), ends });

    expect(said()).toBe(words);
  });
});
