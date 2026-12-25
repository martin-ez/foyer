import { newId, parseRepeat } from "@foyer/shared";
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
