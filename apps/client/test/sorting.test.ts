import { change, newId } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../src/frame/messages";
import { clock } from "../src/household/clock";
import { toSort } from "../src/household/to-sort";
import { Sorting } from "../src/moving/sorting";
import { Paper } from "../src/writing/paper";
import { PretendDevice, today } from "./pretend-device";

let device: PretendDevice;
let sorting: Sorting;
let paper: Paper;
let stop: () => void;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/inbox").open();
  sorting = new Sorting(device.editor, device.household, device.places);
  paper = new Paper(device.inbox, "inbox");
  stop = sorting.follow();
});
afterEach(async () => {
  stop();
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const whole = (day: string) => ({ starts: day, ends: "", timeZone: "" });

function add(title: string, values: { task?: boolean; day?: string; inside?: string } = {}) {
  const { task = true, day, inside = device.inbox } = values;
  const itemId = newId();
  const when = day ? { when: whole(day) } : {};
  device.make(
    change({
      case: "itemCreate",
      value: { itemId, parentId: inside, position: positionIn(inside), title, task, ...when },
    }),
  );
  return itemId;
}

function write(text: string) {
  const lineId = newId();
  const place = { parentId: device.inbox, position: positionIn(device.inbox) };
  device.make(
    change({ case: "lineCreate", value: { lineId, ...place, kind: LineKind.TEXT, text } }),
  );
  return lineId;
}

const positionIn = (parentId: string) => `a${device.view.rowsIn(parentId).length}`;

function tick(itemId: string) {
  const value = { tickId: newId(), itemId, occurrence: "", today };
  device.make(change({ case: "itemTick", value }));
}

const nameOf = (id: string) => device.found(id)?.title ?? device.line(id)?.text ?? "";
const waiting = () => toSort(device.view, clock.get()).map(nameOf);
const lit = () => {
  const now = sorting.lit.get();
  return now && nameOf(now.id);
};
const inHome = () => device.view.rowsIn(device.home).map(({ id }) => nameOf(id));
const undo = () => messages.take();
const said = () => messages.shown.get()?.words;
const spoken = () => messages.spoken.get()?.words;

describe("what waits in the Inbox", () => {
  it("is its rows, tasks or not, what was made on the calendar among them", () => {
    add("Jumper");
    write("Marta’s sister is allergic to nuts");
    const itemId = newId();
    const made = { itemId, parentId: device.inbox, title: "Dentist", when: whole("2026-12-29") };
    device.make(change({ case: "itemCreate", value: made }));

    expect(waiting()).toEqual(["Jumper", "Marta’s sister is allergic to nuts", "Dentist"]);
  });

  it("leaves out what says nothing, what's ticked and what's inside something", () => {
    const jumper = add("Jumper");
    add("");
    write("  ");
    const trip = add("Trip", { task: false });
    add("Tickets", { inside: trip });
    tick(jumper);

    expect(waiting()).toEqual(["Trip"]);
  });
});

describe("sorting", () => {
  beforeEach(() => {
    add("Jumper");
    write("Nuts");
    add("Lamp");
  });

  it("lights the first line, and the next one as each is sent, until there's none", () => {
    sorting.start(paper);
    expect(lit()).toBe("Jumper");
    sorting.send(device.home);
    expect(lit()).toBe("Nuts");
    sorting.send(device.home);
    expect(lit()).toBe("Lamp");
    sorting.send(device.home);

    expect(lit()).toBeNull();
    expect(waiting()).toEqual([]);
    expect(inHome()).toEqual(["Jumper", "Nuts", "Lamp"]);
  });

  it("does nothing when nothing waits", () => {
    device.make(
      ...device.view
        .rowsIn(device.inbox)
        .map(({ id }) => change({ case: "delete", value: { id } })),
    );
    sorting.start(paper);

    expect(sorting.lit.get()).toBeNull();
  });

  it("brings a line back with Undo, and lights it again", () => {
    sorting.start(paper);
    sorting.send(device.home);
    expect(said()).toBe("“Jumper” is in Home, which everyone sees");
    undo();

    expect(lit()).toBe("Jumper");
    expect(waiting()).toEqual(["Jumper", "Nuts", "Lamp"]);
    expect(inHome()).toEqual([]);
  });

  it("lights the last line again when sending it is undone", () => {
    sorting.start(paper);
    sorting.light(device.view.rowsIn(device.inbox).at(-1)?.id ?? "");
    sorting.send(device.home);
    expect(lit()).toBeNull();
    undo();

    expect(lit()).toBe("Lamp");
  });

  it("doesn't light a line whose sending is undone once someone is on another page", () => {
    sorting.start(paper);
    sorting.send(device.home);
    device.places.goTo([{ id: "today", way: "place" }]);
    undo();

    expect(lit()).toBeNull();
    expect(waiting()).toEqual(["Jumper", "Nuts", "Lamp"]);
  });

  it("deletes a line, and brings it back with Undo", () => {
    sorting.start(paper);
    sorting.delete();
    expect(said()).toBe("“Jumper” is deleted");
    expect(waiting()).toEqual(["Nuts", "Lamp"]);
    expect(lit()).toBe("Nuts");
    undo();

    expect(waiting()).toEqual(["Jumper", "Nuts", "Lamp"]);
    expect(lit()).toBe("Jumper");
  });

  it("skips a line, which stays in the Inbox, and goes back to it once it's tapped", () => {
    sorting.start(paper);
    const { id = "" } = sorting.lit.get() ?? {};
    sorting.skip();
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Jumper” stays in your Inbox");
    expect(lit()).toBe("Nuts");
    expect(waiting()).toEqual(["Jumper", "Nuts", "Lamp"]);
    sorting.light(id);

    expect(lit()).toBe("Jumper");
  });

  it("keeps the time of a line, and the time zone it's fixed in, on another day", () => {
    sorting.start(paper);
    const { id = "" } = sorting.lit.get() ?? {};
    const timeZone = "America/New_York";
    const when = { starts: "2026-12-23T09:00", ends: "2026-12-23T10:00", timeZone };
    device.make(change({ case: "itemSetWhen", value: { itemId: id, when } }));

    sorting.putOn("2026-12-28");

    expect(device.found(id)?.when).toMatchObject({
      starts: "2026-12-28T09:00",
      ends: "2026-12-28T10:00",
      timeZone,
    });
  });

  it("ends after the last line, even with some skipped", () => {
    sorting.start(paper);
    sorting.skip();
    sorting.skip();
    sorting.skip();

    expect(sorting.lit.get()).toBeNull();
    expect(waiting()).toHaveLength(3);
  });

  it("puts a line on a day and stays on it, and takes the day away with Undo", () => {
    sorting.start(paper);
    sorting.dating.set(true);
    sorting.putOn("2026-12-26");
    const { id = "" } = sorting.lit.get() ?? {};

    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Jumper” is on Sat 26 Dec");
    expect(device.found(id)?.when?.starts).toBe("2026-12-26");
    expect(sorting.dating.get()).toBe(false);
    expect(lit()).toBe("Jumper");
    device.editor.takeBack();
    expect(device.found(id)?.when).toBeUndefined();
  });

  it("moves a line to another day, and takes its date away", () => {
    sorting.start(paper);
    const { id = "" } = sorting.lit.get() ?? {};
    sorting.putOn("2026-12-26");
    sorting.putOn("2026-12-28");
    expect(device.found(id)?.when?.starts).toBe("2026-12-28");
    sorting.putOn(null);

    expect(device.found(id)?.when).toBeUndefined();
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Jumper” has no date now");
    device.editor.takeBack();
    expect(device.found(id)?.when?.starts).toBe("2026-12-28");
  });

  it("lights the line that's tapped, or the one something tapped is inside", () => {
    const trip = add("Trip", { task: false });
    const tickets = add("Tickets", { inside: trip });
    sorting.start(paper);
    sorting.light(tickets);

    expect(lit()).toBe("Trip");
  });

  it("goes on with the next line when someone takes the lit one away on another device", () => {
    sorting.start(paper);
    const { id = "" } = sorting.lit.get() ?? {};
    device.make(change({ case: "delete", value: { id } }));

    expect(lit()).toBe("Nuts");
  });

  it("stops when someone starts typing, and when they go elsewhere", () => {
    sorting.start(paper);
    device.tap(paper, sorting.lit.get()?.id ?? "");
    expect(sorting.lit.get()).toBeNull();
    sorting.start(paper);
    expect(device.editor.on.get()).toBeNull();
    device.places.goTo([{ id: "today", way: "place" }]);

    expect(sorting.lit.get()).toBeNull();
  });
});
