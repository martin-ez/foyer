import {
  parseRepeat,
  type Repeating,
  readyRules,
  repeatingOf,
  ruleWords,
  type SeriesItem,
} from "@foyer/shared";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { describe, expect, it } from "vitest";
import {
  comingWords,
  endingWords,
  movedAllWords,
  readyWords,
  repeatWords,
  shortRepeatWords,
  timedAllWords,
} from "../src/household/repeat-words";

const clock = { today: "2026-12-21", timeZone: "Europe/Madrid" };
const none = { changed: [], ticked: [] };
const at = (starts: string, timeZone = "") => ({ starts, ends: "", timeZone });
const item = (repeat: string, starts = clock.today, repeatFrom = RepeatFrom.SCHEDULE) => ({
  task: true,
  when: at(starts),
  repeat,
  repeatFrom,
});
const by = (repeat: string, fromTick = false): Repeating => {
  const rule = parseRepeat(repeat);
  if (!rule) throw new Error(`Foyer can't read ${repeat}`);
  return { rule, fromTick };
};

describe("how something repeats, in words", () => {
  it.each([
    ["FREQ=DAILY", "every day", "Daily"],
    ["FREQ=DAILY;INTERVAL=200", "every 200 days", "200 days"],
    ["FREQ=WEEKLY;BYDAY=MO", "every Monday", "Mondays"],
    ["FREQ=WEEKLY;BYDAY=MO,TH", "every Mon and Thu", "Mon, Thu"],
    ["FREQ=WEEKLY;BYDAY=MO,WE,FR", "every Mon, Wed and Fri", "Weekly"],
    ["FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "every weekday", "Weekdays"],
    ["FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA,SU", "every day", "Daily"],
    ["FREQ=WEEKLY;INTERVAL=2", "every 2 weeks on Monday", "2 weeks"],
    ["FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH", "every 2 weeks on Mon and Thu", "2 weeks"],
    ["FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TU,WE,TH,FR", "every 2 weeks on weekdays", "2 weeks"],
    ["FREQ=MONTHLY", "every month on the 21st", "Monthly"],
    ["FREQ=MONTHLY;BYMONTHDAY=-1", "every month on the last day", "Monthly"],
    ["FREQ=MONTHLY;BYMONTHDAY=1,15", "every month on the 1st and 15th", "Monthly"],
    ["FREQ=MONTHLY;BYDAY=3MO", "every month on the third Monday", "Monthly"],
    ["FREQ=MONTHLY;INTERVAL=3;BYDAY=-1MO", "every 3 months on the last Monday", "3 months"],
    ["FREQ=YEARLY", "every year on 21 Dec", "Yearly"],
  ])("%s", (repeat, words, short) => {
    const repeating = repeatingOf(item(repeat));
    expect(repeating && ruleWords(repeating)).toBe(words);
    expect(shortRepeatWords(repeating)).toBe(short);
  });

  it("says when it's counted from the tick", () => {
    const watering = by("FREQ=DAILY;INTERVAL=3", true);
    expect(ruleWords(watering)).toBe("every 3 days after it’s ticked");
    expect(shortRepeatWords(watering)).toBe("3 days");
    expect(ruleWords(by("FREQ=WEEKLY", true))).toBe("every week after it’s ticked");
    expect(shortRepeatWords(by("FREQ=WEEKLY", true))).toBe("Weekly");
  });

  it("says when it ends", () => {
    const ending = (repeat: string) => endingWords(by(repeat).rule, clock.today);
    expect(ending("FREQ=DAILY")).toBe("");
    expect(ending("FREQ=DAILY;UNTIL=20270321")).toBe(", until 21 Mar");
    expect(ending("FREQ=DAILY;UNTIL=20281231")).toBe(", until 31 Dec 2028");
    expect(ending("FREQ=DAILY;COUNT=10")).toBe(", 10 times");
    expect(ending("FREQ=DAILY;COUNT=1")).toBe(", 1 time");
  });

  it("is Never for what doesn't repeat, and nothing after its date in a list", () => {
    expect(shortRepeatWords(null)).toBe("Never");
    expect(repeatWords(item(""), clock.today)).toBe("");
  });

  it("follows the date in a list, which says its day of the month or the year already", () => {
    const listed = (repeat: string) => repeatWords(item(repeat), clock.today);
    expect(listed("FREQ=WEEKLY;BYDAY=MO;UNTIL=20270105")).toBe("every Monday, until 5 Jan");
    expect(listed("FREQ=MONTHLY;BYMONTHDAY=21")).toBe("every month");
    expect(listed("FREQ=MONTHLY;BYDAY=3MO;COUNT=4")).toBe(
      "every month on the third Monday, 4 times",
    );
    expect(listed("FREQ=YEARLY")).toBe("every year");
    expect(repeatWords(item("FREQ=MONTHLY", clock.today, RepeatFrom.TICK), clock.today)).toBe(
      "every month after it’s ticked",
    );
  });

  it("names the ready-made choices", () => {
    expect(readyRules(clock.today).map(readyWords)).toEqual([
      "Every day",
      "Every weekday",
      "Every Monday",
      "Monthly on the 21st",
      "Yearly on 21 Dec",
    ]);
  });
});

describe("the dates that come next, in words", () => {
  const coming = (from: SeriesItem | null, to: Repeating) => comingWords(from, none, to, clock);

  it("are the next three, for an item and for a line that has none yet", () => {
    const rule = by("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH");
    const words = "Then Thu 24 Dec, Mon 4 Jan, Thu 7 Jan";
    expect(coming(item(""), rule)).toBe(words);
    expect(coming(null, rule)).toBe(words);
  });

  it("follow the rule's first date when the item's own isn't one of them", () => {
    expect(coming(item(""), by("FREQ=WEEKLY;BYDAY=TH"))).toBe(
      "Then Thu 31 Dec, Thu 7 Jan, Thu 14 Jan",
    );
  });

  it("use the last day of a month that's too short", () => {
    const repeating = repeatingOf(item("FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1"));
    expect(repeating && coming(item("", "2026-12-31"), repeating)).toBe(
      "Then Sun 31 Jan, Sun 28 Feb, Wed 31 Mar",
    );
  });

  it("are those left before it ends", () => {
    expect(coming(item(""), by("FREQ=DAILY;COUNT=3"))).toBe("Then Tue 22 Dec, Wed 23 Dec");
    expect(coming(item(""), by("FREQ=DAILY;COUNT=1"))).toBe("Only this once");
    const ending = "FREQ=WEEKLY;BYDAY=MO;COUNT=3";
    const lesson = { ...item(ending, "2026-12-07"), task: false };
    expect(coming(lesson, by(ending))).toBe("This is the last one");
  });

  it("are when it's back if it's ticked today, when it's counted from the tick", () => {
    expect(coming(item(""), by("FREQ=DAILY;INTERVAL=3", true))).toBe(
      "Ticked today, it comes back on Thu 24 Dec",
    );
    expect(coming(item(""), by("FREQ=DAILY;INTERVAL=3;COUNT=1", true))).toBe(
      "Ticked today, it won’t come back",
    );
  });
});

describe("where everything went once every date moved, in words", () => {
  it("says how it goes on", () => {
    const thursday = at("2026-12-24T10:00", "Europe/Madrid");
    const tomorrow = at("2026-12-22T10:00", "Europe/Madrid");
    const moved = (repeat: string, when = thursday) =>
      movedAllWords({ ...item(repeat), when }, when, clock);
    expect(moved("FREQ=WEEKLY;BYDAY=TH")).toBe("is now every Thursday, 10:00");
    expect(moved("FREQ=MONTHLY")).toBe("is now every month, from Thu 24 Dec, 10:00");
    expect(moved("FREQ=MONTHLY", tomorrow)).toBe("is now every month, from tomorrow, 10:00");
  });

  it("says the time they all got from one, and where that one went", () => {
    const thursday = at("2026-12-24T10:00", "Europe/Madrid");
    const timed = (occurrence: string, when = thursday) =>
      timedAllWords({ ...item("FREQ=WEEKLY;BYDAY=TH"), when }, occurrence, when, clock);
    expect(timed("2026-12-24")).toBe("is now every Thursday, 10:00");
    expect(timed("2026-12-17")).toBe("is on Thu 24 Dec, just this once, and now always at 10:00");
    expect(timed("2026-12-17", at("2026-12-24"))).toBe("is on Thu 24 Dec, just this once");
  });
});
