import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eventTodayShows } from "../src/today/today-event";

const zone = process.env.TZ;

beforeEach(() => {
  process.env.TZ = "Europe/London";
});

afterEach(() => {
  process.env.TZ = zone;
});

function event(title: string, time: { on?: [string, string]; at?: [string, string] }) {
  return create(ItemSchema, {
    id: title,
    kind: ItemKind.EVENT,
    title,
    startsOn: time.on?.[0] ?? "",
    endsOn: time.on?.[1] ?? "",
    ...(time.at
      ? {
          startsAt: timestampFromMs(Date.parse(`2026-12-02T${time.at[0]}:00Z`)),
          endsAt: timestampFromMs(Date.parse(`2026-12-02T${time.at[1]}:00Z`)),
        }
      : {}),
  });
}

const at = (time: string) => new Date(`2026-12-02T${time}:00Z`);
const shown = (items: ReturnType<typeof event>[], now: string) => {
  const found = eventTodayShows(items, at(now));
  return found && [found.event.title, found.when];
};

describe("eventTodayShows", () => {
  const dentist = event("Dentist", { at: ["16:30", "17:30"] });
  const swimming = event("Swimming", { at: ["17:45", "18:45"] });
  const away = event("Ana away", { on: ["2026-12-01", "2026-12-03"] });

  it("shows the event on now", () => {
    expect(shown([away, dentist, swimming], "16:45")).toEqual(["Dentist", "now"]);
  });

  it("shows the next event in its place once it starts within 30 minutes", () => {
    expect(shown([dentist, swimming], "17:15")).toEqual(["Swimming", "next"]);
    expect(shown([dentist, swimming], "17:14")).toEqual(["Dentist", "now"]);
  });

  it("shows the next event to start today when none is on", () => {
    expect(shown([away, dentist, swimming], "09:00")).toEqual(["Dentist", "next"]);
  });

  it("shows an all-day event once today's events with times are over, and nothing without one", () => {
    expect(shown([away, dentist], "20:00")).toEqual(["Ana away", "all day"]);
    expect(shown([dentist], "20:00")).toBeNull();
  });

  it("shows the one on now that started last when two overlap", () => {
    const school = event("School run", { at: ["16:00", "17:00"] });
    expect(shown([school, dentist], "16:45")).toEqual(["Dentist", "now"]);
  });
});
