import {
  afterTick,
  beforeTick,
  type ChangedDate,
  currentOccurrence,
  occurrenceOf,
  occurrenceStillOn,
  occurrencesAfter,
  occurrencesBetween,
  repeatProblem,
  repeatsFromTick,
  repeatsOn,
  type SeriesHistory,
  type SeriesItem,
  type WhenValue,
} from "@foyer/shared";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { describe, expect, it } from "vitest";

const { SCHEDULE, TICK, UNSPECIFIED } = RepeatFrom;
const madrid = "Europe/Madrid";
const newYork = "America/New_York";

const at = (starts: string, ends = "", timeZone = ""): WhenValue => ({ starts, ends, timeZone });

const event = (when: WhenValue, repeat = ""): SeriesItem => ({
  task: false,
  when,
  repeat,
  repeatFrom: repeat === "" ? UNSPECIFIED : SCHEDULE,
});

const task = (when: WhenValue, repeat: string, repeatFrom = SCHEDULE): SeriesItem => ({
  task: true,
  when,
  repeat,
  repeatFrom,
});

const moved = (occurrence: string, when: WhenValue): ChangedDate => ({
  occurrence,
  when,
  skipped: false,
});
const skipped = (occurrence: string): ChangedDate => ({ occurrence, skipped: true });

describe("whether something can repeat", () => {
  it("needs a date, a rule Foyer counts, and where the next date comes from", () => {
    const when = at("2026-12-22");
    expect(repeatProblem("", UNSPECIFIED, null)).toBe(null);
    expect(repeatProblem("FREQ=DAILY;COUNT=3", SCHEDULE, when)).toBe(null);
    expect(repeatProblem("FREQ=DAILY", TICK, when)).toBe(null);
    expect(repeatProblem("FREQ=DAILY", SCHEDULE, null)).toBe("Something needs a date to repeat.");
    expect(repeatProblem("FREQ=HOURLY", SCHEDULE, when)).toBe(
      "Foyer can't repeat something by this rule.",
    );
    expect(repeatProblem("FREQ=DAILY", UNSPECIFIED, when)).toBe(
      "A rule must say where the next date comes from.",
    );
  });

  it("comes from the tick only for a task whose rule says so", () => {
    expect(repeatsFromTick({ task: true, repeatFrom: TICK })).toBe(true);
    expect(repeatsFromTick({ task: true, repeatFrom: SCHEDULE })).toBe(false);
    expect(repeatsFromTick({ task: false, repeatFrom: TICK })).toBe(false);
  });
});

describe("whether something repeats on a day", () => {
  it("is on the day it starts and those its rule falls on, up to its last", () => {
    const thrice = event(at("2026-12-24T19:00"), "FREQ=WEEKLY;BYDAY=TU;COUNT=3");
    const on = (day: string) => repeatsOn(thrice, day);

    expect(["2026-12-24", "2026-12-29", "2027-01-05"].map(on)).toEqual([true, true, true]);
    expect(["2026-12-22", "2026-12-30", "2027-01-12"].map(on)).toEqual([false, false, false]);
  });

  it("is on none without a date or a rule", () => {
    expect(repeatsOn(event(at("2026-12-22")), "2026-12-22")).toBe(false);
    expect(repeatsOn({ ...event(at("")), when: undefined }, "2026-12-22")).toBe(false);
  });
});

describe("the dates something is on between two days", () => {
  const between = (
    item: SeriesItem,
    [from, to]: [string, string],
    { changed = [], timeZone = madrid }: { changed?: ChangedDate[]; timeZone?: string } = {},
  ) =>
    occurrencesBetween(item, { changed }, { from, to, timeZone }).map(({ occurrence, when }) => [
      occurrence,
      when.starts,
    ]);

  it("are its one date when it doesn't repeat, if it's on any of those days", () => {
    const trip = event(at("2026-12-22", "2026-12-24"));

    expect(between(trip, ["2026-12-24", "2026-12-31"])).toEqual([["", "2026-12-22"]]);
    expect(between(trip, ["2026-12-01", "2026-12-22"])).toEqual([["", "2026-12-22"]]);
    expect(between(trip, ["2026-12-25", "2026-12-31"])).toEqual([]);
    expect(between({ ...trip, when: undefined }, ["2026-12-01", "2026-12-31"])).toEqual([]);
  });

  it("are those its rule falls on, with the times and length of the first", () => {
    const dinner = event(at("2026-12-01T21:00", "2026-12-02T01:00"), "FREQ=WEEKLY;COUNT=4");

    expect(
      occurrencesBetween(dinner, {}, { from: "2026-12-09", to: "2027-01-31", timeZone: madrid }),
    ).toEqual([
      { occurrence: "2026-12-15", when: at("2026-12-15T21:00", "2026-12-16T01:00") },
      { occurrence: "2026-12-22", when: at("2026-12-22T21:00", "2026-12-23T01:00") },
    ]);
  });

  it("include one of several days that started before them", () => {
    const visit = event(at("2026-12-05", "2026-12-08"), "FREQ=WEEKLY");

    expect(between(visit, ["2026-12-15", "2026-12-18"])).toEqual([["2026-12-12", "2026-12-12"]]);
    expect(between(visit, ["2026-12-16", "2026-12-18"])).toEqual([]);
  });

  it("show a moved one where it went, and leave out a skipped one", () => {
    const class_ = event(at("2026-12-01T18:00"), "FREQ=WEEKLY");
    const changed = [
      moved("2026-12-08", at("2026-12-10T17:00")),
      skipped("2026-12-15"),
      { occurrence: "2026-12-22", skipped: false },
      moved("2027-01-05", at("2026-12-30")),
      moved("2026-12-29", at("2027-01-02")),
    ];

    expect(between(class_, ["2026-12-01", "2026-12-31"], { changed })).toEqual([
      ["2026-12-01", "2026-12-01T18:00"],
      ["2026-12-08", "2026-12-10T17:00"],
      ["2026-12-22", "2026-12-22T18:00"],
      ["2027-01-05", "2026-12-30"],
    ]);
  });

  it("ignore a change to a day the rule no longer falls on", () => {
    const class_ = event(at("2026-12-01T18:00"), "FREQ=WEEKLY");
    const changed = [moved("2026-12-09", at("2026-12-11"))];

    expect(between(class_, ["2026-12-07", "2026-12-13"], { changed })).toEqual([
      ["2026-12-08", "2026-12-08T18:00"],
    ]);
  });

  it("keep a time set in Foyer as written, through a clock change and in any time zone", () => {
    const run = event(at("2027-03-26T08:00"), "FREQ=DAILY");
    const dates = [
      ["2027-03-27", "2027-03-27T08:00"],
      ["2027-03-28", "2027-03-28T08:00"],
    ];

    expect(between(run, ["2027-03-27", "2027-03-28"])).toEqual(dates);
    expect(between(run, ["2027-03-27", "2027-03-28"], { timeZone: newYork })).toEqual(dates);
  });

  it("are the days a fixed time falls on in the time zone they're shown in", () => {
    const early = event(at("2026-12-01T02:00", "2026-12-01T03:00", madrid), "FREQ=WEEKLY");
    const late = event(at("2026-12-01T22:00", "", newYork), "FREQ=WEEKLY");

    expect(between(early, ["2026-12-07", "2026-12-07"], { timeZone: newYork })).toEqual([
      ["2026-12-08", "2026-12-08T02:00"],
    ]);
    expect(between(early, ["2026-12-08", "2026-12-08"], { timeZone: newYork })).toEqual([]);
    expect(between(late, ["2026-12-09", "2026-12-09"])).toEqual([
      ["2026-12-08", "2026-12-08T22:00"],
    ]);
  });

  it("move to another day while only one place's clocks have changed", () => {
    const call = event(at("2027-03-02T05:30", "", madrid), "FREQ=WEEKLY");
    const days = (from: string, to: string) => between(call, [from, to], { timeZone: newYork });

    expect(days("2027-03-08", "2027-03-08")).toEqual([["2027-03-09", "2027-03-09T05:30"]]);
    expect(days("2027-03-15", "2027-03-15")).toEqual([]);
    expect(days("2027-03-16", "2027-03-16")).toEqual([["2027-03-16", "2027-03-16T05:30"]]);
    expect(days("2027-03-29", "2027-03-29")).toEqual([["2027-03-30", "2027-03-30T05:30"]]);
  });

  it("are only the current one for a task that repeats from the day it's ticked", () => {
    const plants = task(at("2026-12-01"), "FREQ=WEEKLY", TICK);

    expect(between(plants, ["2026-12-01", "2026-12-31"])).toEqual([["2026-12-01", "2026-12-01"]]);
    expect(between(plants, ["2026-12-02", "2026-12-31"])).toEqual([]);
  });
});

describe("the days a rule falls on", () => {
  const days = (repeat: string, start: string, from: string, to: string) =>
    occurrencesBetween(event(at(start), repeat), {}, { from, to, timeZone: madrid }).map(
      ({ occurrence }) => occurrence,
    );

  it("stop after its last day, or after as many as it counts from the first", () => {
    const [from, to] = ["2026-12-24", "2027-06-30"];

    expect(days("FREQ=DAILY;UNTIL=20261225", "2026-12-22", from, to)).toEqual([
      "2026-12-24",
      "2026-12-25",
    ]);
    expect(days("FREQ=DAILY;COUNT=3", "2026-12-22", from, to)).toEqual(["2026-12-24"]);
    expect(days("FREQ=DAILY;COUNT=2", "2026-12-22", from, to)).toEqual([]);
    expect(days("FREQ=MONTHLY", "2026-12-22", from, "2027-02-28")).toEqual([
      "2027-01-22",
      "2027-02-22",
    ]);
  });

  it("include the day it starts, even off its rule, which its count includes", () => {
    const [from, to] = ["2026-12-01", "2027-06-30"];

    expect(days("FREQ=WEEKLY;BYDAY=TU;COUNT=3", "2026-12-24", from, to)).toEqual([
      "2026-12-24",
      "2026-12-29",
      "2027-01-05",
    ]);
    expect(days("FREQ=WEEKLY;BYDAY=TU;UNTIL=20261228", "2026-12-24", from, to)).toEqual([
      "2026-12-24",
    ]);
  });

  it("are a shorter month's last day when the rule says so, and skip the month otherwise", () => {
    const [from, to] = ["2027-01-01", "2027-04-30"];

    expect(days("FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1", "2027-01-31", from, to)).toEqual(
      ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"],
    );
    expect(days("FREQ=MONTHLY;BYMONTHDAY=31", "2027-01-31", from, to)).toEqual([
      "2027-01-31",
      "2027-03-31",
    ]);
  });

  it("are 28 February between leap years when the rule says so", () => {
    const [from, to] = ["2028-03-01", "2032-12-31"];
    const leapDay = "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1";

    expect(days(leapDay, "2028-02-29", from, to)).toEqual([
      "2029-02-28",
      "2030-02-28",
      "2031-02-28",
      "2032-02-29",
    ]);
    expect(days("FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29", "2028-02-29", from, to)).toEqual([
      "2032-02-29",
    ]);
  });

  it("are in every other week, from the day the rule's weeks start on", () => {
    const [from, to] = ["2026-12-22", "2027-01-17"];
    const everyOther = "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,SU";

    expect(days(everyOther, "2026-12-22", from, to)).toEqual([
      "2026-12-22",
      "2026-12-27",
      "2027-01-05",
      "2027-01-10",
    ]);
    expect(days(`${everyOther};WKST=SU`, "2026-12-22", from, to)).toEqual([
      "2026-12-22",
      "2027-01-03",
      "2027-01-05",
      "2027-01-17",
    ]);
  });
});

describe("the date something is on now", () => {
  const now = (item: SeriesItem, today: string, changed: ChangedDate[] = [], timeZone = madrid) =>
    currentOccurrence(item, { changed }, today, timeZone)?.occurrence;

  it("is its one date when it doesn't repeat, and none without one", () => {
    expect(now(event(at("2026-12-01")), "2026-12-22")).toBe("");
    expect(now({ ...event(at("")), when: undefined }, "2026-12-22")).toBe(undefined);
  });

  it("moves on by the clock once the last day of a date is over, and stays on the last", () => {
    const visit = event(at("2026-12-05", "2026-12-07"), "FREQ=WEEKLY;UNTIL=20261220");

    expect(now(visit, "2026-11-01")).toBe("2026-12-05");
    expect(now(visit, "2026-12-07")).toBe("2026-12-05");
    expect(now(visit, "2026-12-08")).toBe("2026-12-12");
    expect(now(visit, "2027-06-01")).toBe("2026-12-19");
  });

  it("follows dates that were moved or skipped", () => {
    const class_ = event(at("2026-12-01T18:00"), "FREQ=WEEKLY");
    const changed = [skipped("2026-12-08"), moved("2026-12-15", at("2026-12-23T17:00"))];

    expect(currentOccurrence(class_, { changed }, "2026-12-23", madrid)).toEqual({
      occurrence: "2026-12-15",
      when: at("2026-12-23T17:00"),
    });
    expect(now(class_, "2026-12-02", changed)).toBe("2026-12-22");
    expect(now(class_, "2026-12-24", changed)).toBe("2026-12-29");
  });

  it("is over when it is in the time zone it's shown in", () => {
    const early = event(at("2026-12-01T02:00", "", madrid), "FREQ=WEEKLY");

    expect(now(early, "2026-12-01", [], newYork)).toBe("2026-12-08");
    expect(now(early, "2026-12-01")).toBe("2026-12-01");
  });

  it("stays on a task's first date that isn't skipped, however late", () => {
    const bins = task(at("2026-12-01"), "FREQ=WEEKLY;COUNT=3");
    const all = ["2026-12-01", "2026-12-08", "2026-12-15"].map(skipped);

    expect(now(bins, "2026-12-22")).toBe("2026-12-01");
    expect(now(bins, "2026-12-22", all.slice(0, 1))).toBe("2026-12-08");
    expect(now(bins, "2026-12-22", all)).toBe(undefined);
    expect(
      currentOccurrence(
        bins,
        { changed: [moved("2026-12-01", at("2026-12-03"))] },
        "2026-12-22",
        madrid,
      ),
    ).toEqual({ occurrence: "2026-12-01", when: at("2026-12-03") });
  });
});

describe("the date a day names", () => {
  const weekly = event(at("2026-12-01T17:00", "2026-12-01T18:00"), "FREQ=WEEKLY;BYDAY=TU");

  it("is at its times, or where it was moved", () => {
    const usual = at("2026-12-22T17:00", "2026-12-22T18:00");
    expect(occurrenceStillOn(weekly, {}, "2026-12-22")).toEqual({
      occurrence: "2026-12-22",
      when: usual,
    });
    const changed = [moved("2026-12-22", at("2026-12-24"))];
    expect(occurrenceStillOn(weekly, { changed }, "2026-12-22")).toEqual({
      occurrence: "2026-12-22",
      when: at("2026-12-24"),
    });
  });

  it("is none when the rule doesn't fall there, or it's skipped", () => {
    expect(occurrenceStillOn(weekly, {}, "2026-12-23")).toBe(null);
    expect(occurrenceStillOn(weekly, {}, "")).toBe(null);
    const changed = [skipped("2026-12-22")];
    expect(occurrenceStillOn(weekly, { changed }, "2026-12-22")).toBe(null);
  });

  it("is none once a task is ticked for it, even its last", () => {
    const last = task(at("2026-12-22"), "FREQ=DAILY;COUNT=1");
    expect(occurrenceStillOn(last, {}, "2026-12-22")).not.toBe(null);
    expect(occurrenceStillOn(last, { ticked: ["2026-12-22"] }, "2026-12-22")).toBe(null);
  });
});

describe("the dates after the one something is on", () => {
  const none = { changed: [], ticked: [] };
  const days = (item: SeriesItem, history: SeriesHistory, after: string) =>
    occurrencesAfter(item, history, after, 3).map(({ when }) => when.starts);

  it("are its next ones by its rule, as many as asked for, at its times", () => {
    const lesson = event(at("2026-12-21T10:00"), "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH");
    expect(days(lesson, none, "2026-12-21")).toEqual([
      "2026-12-24T10:00",
      "2027-01-04T10:00",
      "2027-01-07T10:00",
    ]);
  });

  it("are those that are left before it ends, and none when it doesn't repeat", () => {
    const twice = event(at("2026-12-21"), "FREQ=DAILY;COUNT=3");
    expect(days(twice, none, "2026-12-22")).toEqual(["2026-12-23"]);
    expect(days(event(at("2026-12-21")), none, "2026-12-21")).toEqual([]);
  });

  it("leave out what was skipped or ticked, and show a moved one where it went", () => {
    const bins = task(at("2026-12-21"), "FREQ=DAILY");
    const history = {
      changed: [skipped("2026-12-22"), moved("2026-12-24", at("2026-12-30"))],
      ticked: ["2026-12-23"],
    };
    expect(days(bins, history, "2026-12-21")).toEqual(["2026-12-25", "2026-12-26", "2026-12-30"]);
  });
});

describe("a repeating task once it's ticked", () => {
  const bins = task(at("2026-12-01T09:00", "2026-12-01T10:00"), "FREQ=WEEKLY");
  const goesTo = (
    item: SeriesItem,
    today: string,
    { occurrence = "2026-12-01", ...history }: SeriesHistory & { occurrence?: string } = {},
  ) => {
    const next = afterTick(item, history, occurrence, today);
    return next && [next.when.starts, next.repeat];
  };

  it("goes to its next date, at the same times", () => {
    expect(afterTick(bins, {}, "2026-12-01", "2026-12-01")).toEqual({
      when: at("2026-12-08T09:00", "2026-12-08T10:00"),
      repeat: "FREQ=WEEKLY",
    });
    expect(goesTo(bins, "2026-11-29")).toEqual(["2026-12-08T09:00", "FREQ=WEEKLY"]);
  });

  it("leaves behind the dates it missed when it's late", () => {
    expect(goesTo(bins, "2026-12-10")).toEqual(["2026-12-15T09:00", "FREQ=WEEKLY"]);
    expect(goesTo(bins, "2026-12-15")).toEqual(["2026-12-22T09:00", "FREQ=WEEKLY"]);
  });

  it("leaves out dates that were skipped or ticked ahead, but not one moved to later", () => {
    const changed = [skipped("2026-12-08"), moved("2026-12-15", at("2026-12-24"))];

    expect(goesTo(bins, "2026-12-01", { changed })).toEqual(["2026-12-15T09:00", "FREQ=WEEKLY"]);
    expect(goesTo(bins, "2026-12-16", { changed })).toEqual(["2026-12-15T09:00", "FREQ=WEEKLY"]);
    expect(goesTo(bins, "2026-12-01", { changed, ticked: ["2026-12-15"] })).toEqual([
      "2026-12-22T09:00",
      "FREQ=WEEKLY",
    ]);
  });

  it("has as many dates left as its rule counts, the missed ones among them", () => {
    const counted = { ...bins, repeat: "FREQ=WEEKLY;COUNT=4" };

    expect(goesTo(counted, "2026-12-01")).toEqual(["2026-12-08T09:00", "FREQ=WEEKLY;COUNT=3"]);
    expect(goesTo(counted, "2026-12-10")).toEqual(["2026-12-15T09:00", "FREQ=WEEKLY;COUNT=2"]);
    expect(goesTo(counted, "2026-12-22")).toBe(null);
  });

  it("has no next date after its last day, or without a rule Foyer counts", () => {
    expect(goesTo({ ...bins, repeat: "FREQ=WEEKLY;UNTIL=20261207" }, "2026-12-01")).toBe(null);
    expect(goesTo({ ...bins, repeat: "" }, "2026-12-01")).toBe(null);
    expect(goesTo({ ...bins, repeat: "FREQ=HOURLY" }, "2026-12-01")).toBe(null);
  });

  it("counts from the day it's ticked when its rule says so", () => {
    const plants = { ...bins, repeatFrom: TICK };
    const monthly = { ...plants, repeat: "FREQ=MONTHLY" };

    expect(goesTo(plants, "2026-12-10")).toEqual(["2026-12-17T09:00", "FREQ=WEEKLY"]);
    expect(goesTo(monthly, "2027-01-31")).toEqual(["2027-02-28T09:00", "FREQ=MONTHLY"]);
    expect(goesTo({ ...plants, repeat: "FREQ=WEEKLY;COUNT=2" }, "2026-12-10")).toEqual([
      "2026-12-17T09:00",
      "FREQ=WEEKLY;COUNT=1",
    ]);
    expect(goesTo({ ...plants, repeat: "FREQ=WEEKLY;COUNT=1" }, "2026-12-10")).toBe(null);
    expect(goesTo({ ...plants, repeat: "FREQ=WEEKLY;UNTIL=20261216" }, "2026-12-10")).toBe(null);
  });

  it("counts from the day it's ticked when that's early too", () => {
    const plants = { ...bins, repeatFrom: TICK };

    expect(goesTo(plants, "2026-11-20")).toEqual(["2026-11-27T09:00", "FREQ=WEEKLY"]);
  });

  it("never goes to the date just ticked", () => {
    const plants = { ...bins, repeatFrom: TICK };

    expect(goesTo(plants, "2026-11-24")).toEqual(["2026-12-08T09:00", "FREQ=WEEKLY"]);
  });

  it.each([
    [SCHEDULE, "FREQ=WEEKLY", "2026-12-10"],
    [SCHEDULE, "FREQ=WEEKLY;COUNT=5", "2026-12-10"],
    [SCHEDULE, "FREQ=WEEKLY;UNTIL=20261231", "2026-12-10"],
    [TICK, "FREQ=WEEKLY;COUNT=5", "2026-12-10"],
  ])("goes back to its date and rule once it's unticked (%s, %s)", (repeatFrom, repeat, today) => {
    const before = { ...bins, repeat, repeatFrom };
    const after = afterTick(before, {}, "2026-12-01", today);
    if (!after) throw new Error("The task had no next date.");

    expect(beforeTick({ ...before, ...after }, "2026-12-01")).toEqual({
      when: before.when,
      repeat,
    });
  });
});

describe("the occurrence a tick is for", () => {
  const plain: SeriesItem = { task: true, repeat: "", repeatFrom: UNSPECIFIED };
  const clean = task(at("2026-12-01"), "FREQ=WEEKLY");
  const shopping = event(at("2026-12-01T18:00"), "FREQ=WEEKLY");
  const tickOf = (today: string, ...outwards: { item: SeriesItem; history: SeriesHistory }[]) =>
    occurrenceOf(outwards, today, madrid);

  it("is the current date of the first thing that repeats, from the task outwards", () => {
    const [inside, repeating] = [
      { item: plain, history: {} },
      { item: clean, history: {} },
    ];

    expect(tickOf("2026-12-10", repeating)).toBe("2026-12-01");
    expect(tickOf("2026-12-10", inside, inside, repeating)).toBe("2026-12-01");
    expect(tickOf("2026-12-10", inside)).toBe("");
  });

  it("changes once a repeating task is ticked, so what's inside it is open again", () => {
    const next = afterTick(clean, {}, "2026-12-01", "2026-12-01");
    const inside = { item: plain, history: {} };

    expect(tickOf("2026-12-01", inside, { item: { ...clean, ...next }, history: {} })).toBe(
      "2026-12-08",
    );
  });

  it("changes by the clock inside anything else, past a date that was skipped", () => {
    const inside = { item: plain, history: {} };
    const weekly = { item: shopping, history: { changed: [skipped("2026-12-08")] } };

    expect(tickOf("2026-12-01", inside, weekly)).toBe("2026-12-01");
    expect(tickOf("2026-12-02", inside, weekly)).toBe("2026-12-15");
  });

  it("is still a day of the series once every date was skipped", () => {
    const once = { ...clean, repeat: "FREQ=WEEKLY;COUNT=1" };

    expect(
      tickOf("2026-12-10", { item: once, history: { changed: [skipped("2026-12-01")] } }),
    ).toBe("2026-12-01");
  });
});
