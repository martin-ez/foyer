import { create } from "@bufbuild/protobuf";
import { otherEventsBetween } from "@foyer/shared/documents";
import {
  OtherCalendarSchema,
  OtherEventSchema,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { expect, it } from "vitest";

const work = create(OtherCalendarSchema, { id: "work", name: "Work" });

const event = (title: string, starts: string, ends = "", timeZone = "") =>
  create(OtherEventSchema, {
    ...{ id: title, title, calendarId: "work" },
    when: { starts, ends, timeZone },
  });

const titles = (events: ReturnType<typeof event>[], from: string, to = from) =>
  otherEventsBetween(events, [work], { from, to, timeZone: "Europe/Madrid" }).map(
    ({ title, calendar, place }) => `${title}, ${calendar}: ${place}`,
  );

it("gives the events on some days in the order they start, by the calendar's own clock", () => {
  const events = [
    event("Late call", "2026-12-21T19:00", "2026-12-21T20:00", "America/New_York"),
    event("Conference", "2026-12-20", "2026-12-23"),
    event("Holiday", "2026-12-22"),
    event("Yesterday", "2026-12-21"),
  ];

  expect(titles(events, "2026-12-22")).toEqual([
    "Conference, Work: days",
    "Holiday, Work: name",
    "Late call, Work: hour",
  ]);
});

it("leaves out the events of a calendar that's gone", () => {
  const gone = { ...event("Review", "2026-12-22"), calendarId: "gone" };
  expect(titles([gone], "2026-12-22")).toEqual([]);
});
