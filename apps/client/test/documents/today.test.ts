import { formatRepeat, repeatOn } from "@foyer/shared/documents";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { beforeEach, describe, expect, it } from "vitest";
import { comingDays, onToday } from "../../src/documents/household/today";
import { clock, on, PretendHousehold } from "./pretend-household";

const never = Number.POSITIVE_INFINITY;
const weekly = {
  repeat: formatRepeat(repeatOn("weekly", "2026-12-22")),
  repeatFrom: RepeatFrom.SCHEDULE,
};

let household: PretendHousehold;
beforeEach(() => {
  household = new PretendHousehold();
});

const today = (since = never) => household.titles(onToday(household.view, clock, since));

describe("onToday", () => {
  it("puts late tasks first, then what has a time, then the rest", () => {
    household.item("Any time", { when: on("2026-12-22") });
    household.item("Dentist", { when: on("2026-12-22", "16:00"), task: false });
    household.item("Late", { when: on("2026-12-20") });
    household.item("Bakery", { when: on("2026-12-22", "10:00") });
    household.item("Tomorrow", { when: on("2026-12-23") });
    household.item("Some day");
    expect(today()).toEqual(["Late", "Bakery", "Dentist", "Any time"]);
  });

  it("leaves out what was on an earlier day and isn't a task", () => {
    household.item("Party", { when: on("2026-12-20"), task: false });
    expect(today()).toEqual([]);
  });

  it("keeps a late task ticked while the list is open, and drops it from the next", () => {
    const at = household.tick(household.item("Late", { when: on("2026-12-20") }));
    expect(today(at)).toEqual(["Late"]);
    expect(today(at + 1)).toEqual([]);
  });

  it("doesn't bring in a task of a later day that's ticked elsewhere", () => {
    const at = household.tick(household.item("Tomorrow", { when: on("2026-12-23") }));
    expect(today(at)).toEqual([]);
  });
});

describe("comingDays", () => {
  it("gives each day with something, with what repeats on each of its dates", () => {
    household.item("Bins", { when: on("2026-12-22"), ...weekly });
    household.item("Dentist", { when: on("2026-12-24", "16:00"), task: false });
    const days = comingDays(household.view, clock, "2026-12-31");
    expect(days.map(({ day, ids }) => [day, ...household.titles(ids)])).toEqual([
      ["2026-12-22", "Bins"],
      ["2026-12-24", "Dentist"],
      ["2026-12-29", "Bins"],
    ]);
  });
});
