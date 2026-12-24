import {
  countedFrom,
  countedIn,
  datesPassed,
  endingBy,
  formatRepeat,
  isSameRule,
  onceRepeating,
  parseRepeat,
  readyRules,
  repeatingOf,
  type SeriesItem,
  type SeriesRule,
  waysInMonth,
  withDayTurned,
} from "@foyer/shared/documents";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { describe, expect, it } from "vitest";

const { SCHEDULE, TICK, UNSPECIFIED } = RepeatFrom;
const monday = "2026-12-21";

const rule = (text: string): SeriesRule => {
  const parsed = parseRepeat(text);
  if (!parsed) throw new Error(`Foyer can't read ${text}`);
  return parsed;
};
const by = (text: string, fromTick = false) => ({ rule: rule(text), fromTick });
const said = ({ rule: made, fromTick }: { rule: SeriesRule; fromTick: boolean }) =>
  `${formatRepeat(made)}${fromTick ? " from the tick" : ""}`;
const on = (starts: string) => ({ starts, ends: "", timeZone: "" });
const item = (starts: string, repeat = "", repeatFrom = SCHEDULE, task = false): SeriesItem => ({
  task,
  when: on(starts),
  repeat,
  repeatFrom: repeat === "" ? UNSPECIFIED : repeatFrom,
});

describe("how an item repeats", () => {
  it("is its rule, with the days its first date gives when it leaves them out", () => {
    const read = (repeat: string) => {
      const repeating = repeatingOf(item(monday, repeat));
      return repeating && said(repeating);
    };
    expect(read("")).toBeNull();
    expect(read("FREQ=DAILY;INTERVAL=200")).toBe("FREQ=DAILY;INTERVAL=200");
    expect(read("FREQ=WEEKLY;INTERVAL=2")).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO");
    expect(read("FREQ=MONTHLY;COUNT=4")).toBe("FREQ=MONTHLY;BYMONTHDAY=21;COUNT=4");
    expect(read("FREQ=YEARLY")).toBe("FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=21");
    expect(read("FREQ=MONTHLY;BYDAY=-1FR")).toBe("FREQ=MONTHLY;BYDAY=-1FR");
  });

  it("has no days when it's counted from the tick", () => {
    const watering = repeatingOf(item(monday, "FREQ=WEEKLY", TICK, true));
    expect(watering && said(watering)).toBe("FREQ=WEEKLY from the tick");
  });
});

describe("the ready-made rules", () => {
  it("follow from the date", () => {
    expect(readyRules(monday).map(formatRepeat)).toEqual([
      "FREQ=DAILY",
      "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
      "FREQ=WEEKLY;BYDAY=MO",
      "FREQ=MONTHLY;BYMONTHDAY=21",
      "FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=21",
    ]);
  });

  it("use the last day of a month that's too short", () => {
    expect(readyRules("2027-01-31").map(formatRepeat)).toContain(
      "FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1",
    );
  });

  it("are the same as another rule only when that gives the same dates and ends alike", () => {
    const daily = rule("FREQ=DAILY");
    expect(isSameRule(daily, rule("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA,SU"))).toBe(true);
    expect(isSameRule(daily, rule("FREQ=DAILY;INTERVAL=2"))).toBe(false);
    expect(isSameRule(daily, rule("FREQ=DAILY;COUNT=5"))).toBe(false);
    expect(
      isSameRule(
        rule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TU,WE,TH,FR,SA,SU"),
        rule("FREQ=DAILY;INTERVAL=2"),
      ),
    ).toBe(false);
  });
});

describe("changing one part of a rule", () => {
  const ending = "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;UNTIL=20270321";

  it("counts in another unit from the date's day, and keeps the rest", () => {
    const inUnit = (unit: SeriesRule["frequency"]) => said(countedIn(by(ending), unit, monday));
    expect(inUnit("daily")).toBe("FREQ=DAILY;INTERVAL=2;UNTIL=20270321");
    expect(inUnit("weekly")).toBe(ending);
    expect(inUnit("monthly")).toBe("FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=21;UNTIL=20270321");
    expect(inUnit("yearly")).toBe("FREQ=YEARLY;INTERVAL=2;BYMONTH=12;BYMONTHDAY=21;UNTIL=20270321");
    expect(said(countedIn(by("FREQ=DAILY;COUNT=4", true), "monthly", monday))).toBe(
      "FREQ=MONTHLY;COUNT=4 from the tick",
    );
  });

  it("counts from the tick without any days, and from the date's day again", () => {
    const ticked = countedFrom(by(ending), true, monday);
    expect(said(ticked)).toBe("FREQ=WEEKLY;INTERVAL=2;UNTIL=20270321 from the tick");
    expect(said(countedFrom(ticked, false, monday))).toBe(
      "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;UNTIL=20270321",
    );
  });

  it("turns a day of the week on and off, and always keeps one", () => {
    const mondays = rule("FREQ=WEEKLY;BYDAY=MO;COUNT=6");
    const both = withDayTurned(mondays, "SU");
    expect(formatRepeat(both)).toBe("FREQ=WEEKLY;BYDAY=MO,SU;COUNT=6");
    expect(formatRepeat(withDayTurned(both, "MO"))).toBe("FREQ=WEEKLY;BYDAY=SU;COUNT=6");
    expect(withDayTurned(mondays, "MO")).toEqual(mondays);
  });

  it("offers the day of the month, its weekday's place, and the last one in the last week", () => {
    const ways = (date: string) =>
      waysInMonth(rule("FREQ=MONTHLY;INTERVAL=3;COUNT=8"), date).map(formatRepeat);
    expect(ways(monday)).toEqual([
      "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=21;COUNT=8",
      "FREQ=MONTHLY;INTERVAL=3;BYDAY=3MO;COUNT=8",
    ]);
    expect(ways("2026-12-28")).toEqual([
      "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=28;COUNT=8",
      "FREQ=MONTHLY;INTERVAL=3;BYDAY=4MO;COUNT=8",
      "FREQ=MONTHLY;INTERVAL=3;BYDAY=-1MO;COUNT=8",
    ]);
    expect(ways("2026-12-30")).toEqual([
      "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=28,29,30;BYSETPOS=-1;COUNT=8",
      "FREQ=MONTHLY;INTERVAL=3;BYDAY=-1WE;COUNT=8",
    ]);
  });

  it("ends on a date, after a number of times or never, one of them at a time", () => {
    const counted = endingBy(rule(ending), { count: 10 });
    expect(formatRepeat(counted)).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;COUNT=10");
    expect(formatRepeat(endingBy(counted, { until: "2027-03-21" }))).toBe(ending);
    expect(formatRepeat(endingBy(counted, {}))).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH");
  });
});

describe("an item once it repeats some other way", () => {
  const once = (
    from: SeriesItem | null,
    to: ReturnType<typeof by>,
    current = from?.when ? { occurrence: from.when.starts, when: from.when } : null,
  ) => {
    const { when, repeat, repeatFrom } = onceRepeating(from, to, current, monday);
    return [when.starts, repeat, repeatFrom];
  };
  const lessons = item("2026-12-07", "FREQ=WEEKLY;BYDAY=MO;COUNT=10");
  const third = { occurrence: monday, when: on(monday) };

  it("starts on its date, or today without one", () => {
    expect(once(item("2026-12-23"), by("FREQ=DAILY"))).toEqual([
      "2026-12-23",
      "FREQ=DAILY",
      SCHEDULE,
    ]);
    expect(once(null, by("FREQ=DAILY;INTERVAL=3", true))).toEqual([
      monday,
      "FREQ=DAILY;INTERVAL=3",
      TICK,
    ]);
  });

  it("moves to the rule's first date when its own isn't one of them", () => {
    expect(once(item(monday), by("FREQ=WEEKLY;INTERVAL=2;BYDAY=TH"))).toEqual([
      "2026-12-24",
      "FREQ=WEEKLY;INTERVAL=2;BYDAY=TH",
      SCHEDULE,
    ]);
    expect(once(item("2026-12-23T10:00"), by("FREQ=MONTHLY;BYDAY=1MO"))[0]).toBe(
      "2027-01-04T10:00",
    );
  });

  it("goes on from the date it's on now, with as many dates as it had left", () => {
    expect(once(lessons, by("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;COUNT=10"), third)).toEqual([
      monday,
      "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;COUNT=8",
      SCHEDULE,
    ]);
    expect(datesPassed(lessons, third)).toBe(2);
    expect(datesPassed(item(monday), third)).toBe(0);
  });

  it("keeps the dates it had when only its end changes", () => {
    expect(once(lessons, by("FREQ=WEEKLY;BYDAY=MO;UNTIL=20270321"), third)).toEqual([
      "2026-12-07",
      "FREQ=WEEKLY;BYDAY=MO;UNTIL=20270321",
      SCHEDULE,
    ]);
  });

  it("isn't tied to a date that was moved just once", () => {
    const moved = { occurrence: monday, when: on("2026-12-22") };
    expect(once(lessons, by("FREQ=WEEKLY;BYDAY=MO,TH;COUNT=10"), moved)).toEqual([
      monday,
      "FREQ=WEEKLY;BYDAY=MO,TH;COUNT=8",
      SCHEDULE,
    ]);
  });
});
