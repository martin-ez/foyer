import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { movesItsItem, moveToDayQuestion } from "../src/calendar/moving-to-day";

const zone = process.env.TZ;

beforeEach(() => {
  process.env.TZ = "Europe/Madrid";
});

afterEach(() => {
  process.env.TZ = zone;
});

const bins = create(ItemSchema, {
  id: "bins",
  kind: ItemKind.TASK,
  title: "Bins out",
  date: "2026-12-02",
  time: "19:00",
});

function event(more: MessageInitShape<typeof ItemSchema>) {
  return create(ItemSchema, { id: "event", kind: ItemKind.EVENT, title: "Dentist", ...more });
}

describe("moveToDayQuestion", () => {
  it("asks to move a task to the day and time it was dropped at, saying where it is", () => {
    expect(moveToDayQuestion(bins, { date: "2026-12-03", time: 8 * 60 }, "en-GB")).toEqual({
      question: "Move “Bins out” to Thursday 3 at 8:00?",
      detail: "It's on Wednesday 2 at 19:00.",
    });
  });

  it("asks only about the day when the time stays the same, as the design asks it", () => {
    expect(moveToDayQuestion(bins, { date: "2026-12-03", time: 19 * 60 }, "en-GB")).toEqual({
      question: "Move “Bins out” to Thursday 3?",
      detail: "It's on Wednesday 2 at 19:00.",
    });
  });

  it("says a task dropped in a day's head loses its time and leaves the day's page", () => {
    expect(moveToDayQuestion(bins, { date: "2026-12-03", time: null }, "en-GB")).toEqual({
      question: "Move “Bins out” to Thursday 3, without a time?",
      detail:
        "It's on Wednesday 2 at 19:00. Without a time, it's on Thursday's list, not its page.",
    });
  });

  it("says an event moves in Google Calendar too", () => {
    const dentist = event({
      startsAt: timestampFromMs(new Date(2026, 11, 2, 9, 30).getTime()),
      endsAt: timestampFromMs(new Date(2026, 11, 2, 10, 30).getTime()),
    });

    expect(moveToDayQuestion(dentist, { date: "2026-12-04", time: 11 * 60 }, "en-GB")).toEqual({
      question: "Move “Dentist” to Friday 4 at 11:00?",
      detail: "It's on Wednesday 2 at 9:30. It moves in Google Calendar too.",
    });
  });

  it("asks to move an event dropped in a day's head there all day", () => {
    const away = event({ title: "Away", startsOn: "2026-12-02", endsOn: "2026-12-02" });

    expect(moveToDayQuestion(away, { date: "2026-12-05", time: null }, "en-GB")).toEqual({
      question: "Move “Away” to Saturday 5, all day?",
      detail: "It's on Wednesday 2, all day. It moves in Google Calendar too.",
    });
  });

  it("says the first and last days of an event over several days", () => {
    const visit = event({ title: "Gran staying", startsOn: "2026-12-02", endsOn: "2026-12-04" });
    const late = event({
      title: "Party",
      startsAt: timestampFromMs(new Date(2026, 11, 2, 22).getTime()),
      endsAt: timestampFromMs(new Date(2026, 11, 3, 2).getTime()),
    });

    expect(moveToDayQuestion(visit, { date: "2026-12-05", time: null }, "en-GB").detail).toBe(
      "It's from Wednesday 2 to Friday 4. It moves in Google Calendar too.",
    );
    expect(moveToDayQuestion(late, { date: "2026-12-05", time: 20 * 60 }, "en-GB").detail).toBe(
      "It's from Wednesday 2 at 22:00 to Thursday 3. It moves in Google Calendar too.",
    );
  });

  it("writes times on a twelve-hour clock in a language that uses one", () => {
    expect(moveToDayQuestion(bins, { date: "2026-12-03", time: 8 * 60 }, "en-US")).toEqual({
      question: "Move “Bins out” to Thursday 3 at 8:00 AM?",
      detail: "It's on Wednesday 2 at 7:00 PM.",
    });
  });
});

describe("movesItsItem", () => {
  it("moves a task only from the sticker on its date, not a done occurrence's", () => {
    expect(movesItsItem(bins, "2026-12-02")).toBe(true);
    expect(movesItsItem(bins, "2026-11-25")).toBe(false);
  });

  it("moves an event from the sticker on any of its days", () => {
    const visit = event({ title: "Gran staying", startsOn: "2026-12-02", endsOn: "2026-12-04" });

    expect(movesItsItem(visit, "2026-12-03")).toBe(true);
  });
});
