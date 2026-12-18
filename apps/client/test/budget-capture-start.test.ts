import type { RepeatRule } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import {
  addedToKind,
  comingApart,
  everyMonth,
  howOftenChip,
  howOftenOffers,
  monthlyLine,
  offerOfRule,
  ruleOnNewDay,
} from "../src/capture/budget-capture-start";

const locale = "en-US";
const due = "2026-12-18";
const weekly = (interval: number): RepeatRule => ({ frequency: "weekly", interval, days: [] });
const monthly = (interval: number): RepeatRule => ({ frequency: "monthly", interval, on: null });
const twice: RepeatRule = { frequency: "monthly", interval: 1, on: { days: [4, 18] } };
const yearly: RepeatRule = { frequency: "yearly", interval: 1, on: null };

describe("howOftenChip", () => {
  it("says how often an item comes in a word or a few", () => {
    expect(howOftenChip(everyMonth)).toBe("Monthly");
    expect(howOftenChip(weekly(1))).toBe("Every week");
    expect(howOftenChip(weekly(2))).toBe("Every 2 weeks");
    expect(howOftenChip(twice)).toBe("Twice a month");
    expect(howOftenChip(monthly(3))).toBe("Every 3 months");
    expect(howOftenChip(yearly)).toBe("Yearly");
  });
});

describe("howOftenOffers", () => {
  it("offers every week to every year, worded from the due date", () => {
    const offers = howOftenOffers(due, everyMonth, locale);
    expect(offers.map(({ label, on }) => [label, on])).toEqual([
      ["Every week", "on Fridays"],
      ["Every 2 weeks", "on Fridays"],
      ["Twice a month", "on the 4th and the 18th"],
      ["Every month", "on the 18th"],
      ["Every 3 months", "on the 18th"],
      ["Every year", "on December 18"],
    ]);
  });

  it("lets only every few weeks or months change how far apart they come", () => {
    const offers = howOftenOffers(due, everyMonth, locale);
    expect(offers.map(({ apart }) => apart?.unit ?? null)).toEqual([
      null,
      "weeks",
      null,
      null,
      "months",
      null,
    ]);
  });

  it("keeps how far apart the item comes now in its offer", () => {
    const offers = howOftenOffers(due, weekly(4), locale);
    expect(offers[1]?.label).toBe("Every 4 weeks");
    expect(offers[1]?.apart?.every).toBe(4);
    expect(offers[4]?.label).toBe("Every 3 months");
  });
});

describe("offerOfRule", () => {
  it("finds the offer a rule is, or none", () => {
    const offers = howOftenOffers(due, everyMonth, locale);
    expect(offerOfRule(offers, everyMonth)).toBe(3);
    expect(offerOfRule(offers, weekly(1))).toBe(0);
    expect(offerOfRule(offers, monthly(6))).toBeNull();
  });
});

describe("comingApart", () => {
  const offers = howOftenOffers(due, everyMonth, locale);

  it("comes the chosen number of weeks or months apart, from 2 up to a year", () => {
    const weeks = offers[1];
    const months = offers[4];
    if (!weeks || !months) throw new Error("No offers apart");
    expect(comingApart(weeks, 5)).toEqual(weekly(5));
    expect(comingApart(weeks, 1)).toEqual(weekly(2));
    expect(comingApart(weeks, 60)).toEqual(weekly(52));
    expect(comingApart(months, 13)).toEqual(monthly(12));
  });

  it("leaves an offer that doesn't come apart as it is", () => {
    const month = offers[3];
    if (!month) throw new Error("No monthly offer");
    expect(comingApart(month, 4)).toEqual(month.rule);
  });
});

describe("ruleOnNewDay", () => {
  it("moves twice a month to the new due day and keeps any other rule", () => {
    expect(ruleOnNewDay(twice, "2027-01-02")).toEqual({
      frequency: "monthly",
      interval: 1,
      on: { days: [2, 16] },
    });
    expect(ruleOnNewDay(weekly(2), "2027-01-02")).toEqual(weekly(2));
  });
});

describe("monthlyLine", () => {
  it("says what an item that doesn't come monthly comes to in a month", () => {
    expect(monthlyLine(15000n, weekly(1), "USD", locale)).toBe("$650 a month");
    expect(monthlyLine(120000n, yearly, "USD", locale)).toBe("$100 a month");
  });

  it("says nothing for an item that comes every month", () => {
    expect(monthlyLine(15000n, everyMonth, "USD", locale)).toBeNull();
  });
});

describe("addedToKind", () => {
  it("says which kind an added item is in", () => {
    expect(addedToKind(" Internet ", "expense")).toBe("“Internet” is in Expenses");
    expect(addedToKind("Car loan", "debt")).toBe("“Car loan” is in Debt");
  });

  it("says which draft an item added to one is in", () => {
    expect(addedToKind("Gym", "subscription", "Trim subscriptions")).toBe(
      "“Gym” is in Subscriptions in “Trim subscriptions”",
    );
  });
});
