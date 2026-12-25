import { create } from "@bufbuild/protobuf";
import { type BudgetOften, budgetRepeat, oftenWords } from "@foyer/shared";
import { BudgetItemSchema, BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { ItemSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { describe, expect, it } from "vitest";
import {
  aMonth,
  changesWords,
  dueWords,
  eachTimeWords,
  leftWords,
  oftenChoice,
  rateTyped,
  rateWords,
  shareWords,
  shortOftenWords,
  statementDay,
} from "../src/budget/budget-words";

const comes = (often: BudgetOften) => budgetRepeat(often, "2026-12-22");
const every5Months = "FREQ=MONTHLY;INTERVAL=5;BYMONTHDAY=3";

describe("what's left each month", () => {
  it("is said to the dollar, and as over when more goes out", () => {
    expect(leftWords(710_40, null, "USD")).toEqual({
      ...{ now: "$710", was: null, rest: "left each month", isOver: false },
    });
    expect(leftWords(-90_00, null, "USD")).toEqual({
      ...{ now: "$90", was: null, rest: "over each month", isOver: true },
    });
  });

  it("is nothing when it's less than half a dollar either way", () => {
    for (const left of [0, 49, -49]) {
      expect(leftWords(left, null, "USD")).toMatchObject({
        ...{ now: "Nothing", rest: "left each month", isOver: false },
      });
    }
  });

  it("has the plan's beside it only when a draft makes it say something else", () => {
    expect(leftWords(100_00, -20_00, "USD")).toMatchObject({ now: "$100", was: "$20 over" });
    expect(leftWords(-20_00, 100_00, "USD")).toMatchObject({ now: "$20", was: "$100" });
    expect(leftWords(100_10, 100_00, "USD").was).toBeNull();
  });

  it("is in whole units of a currency without smaller ones", () => {
    expect(leftWords(7100, null, "JPY").now).toBe("¥7,100");
  });
});

describe("a share", () => {
  it("is a whole percent, or the least there is a word for", () => {
    expect(shareWords(0.584, "<1%")).toBe("58%");
    expect(shareWords(1, "<1%")).toBe("100%");
    expect(shareWords(0.01, "<1%")).toBe("1%");
    expect(shareWords(0.0099, "<1%")).toBe("<1%");
  });
});

describe("how often a budget item comes", () => {
  it.each<[BudgetOften, string, string, string]>([
    ["weekly", "every week", "Weekly", "Every week"],
    ["fortnightly", "every 2 weeks", "2 weeks", "Every 2 weeks"],
    ["twiceMonthly", "twice a month", "Twice a month", "Twice a month"],
    ["monthly", "every month", "Monthly", "Every month"],
    ["quarterly", "every 3 months", "3 months", "Every 3 months"],
    ["yearly", "every year", "Yearly", "Every year"],
  ])("is said for %s in a sentence, a tool and a choice", (often, sentence, tool, choice) => {
    expect(oftenWords(comes(often))).toBe(sentence);
    expect(shortOftenWords(comes(often))).toBe(tool);
    expect(oftenChoice(often)).toBe(choice);
  });

  it("is said for a rule that isn't one of the choices", () => {
    expect(oftenWords(every5Months)).toBe("every 5 months");
    expect(shortOftenWords(every5Months)).toBe("5 months");
  });

  it("follows when a bill is due", () => {
    const bill = create(ItemSchema, {
      when: { starts: "2027-01-01" },
      repeat: comes("fortnightly"),
    });
    expect(dueWords(bill, "2026-12-22")).toBe("is due Fri 1 Jan, then every 2 weeks");
    expect(dueWords(bill, "2026-12-31")).toBe("is due tomorrow, then every 2 weeks");
  });

  it("says what it makes in a month only when that isn't what comes each time", () => {
    const { BUDGET, EXPENSE } = BudgetKind;
    const words = (kind: BudgetKind, often: BudgetOften) =>
      eachTimeWords({ budget: create(BudgetItemSchema, { kind }), repeat: comes(often) }, "$15");
    expect(words(EXPENSE, "monthly")).toBe("a month");
    expect(words(BUDGET, "monthly")).toBe("a month");
    expect(words(EXPENSE, "quarterly")).toBe("every 3 months, $15 a month");
  });
});

describe("a Debt's words", () => {
  it("have its rate as someone types it, and with its sign", () => {
    expect([rateTyped(19_90), rateWords(19_90)]).toEqual(["19.9", "19.9%"]);
    expect([rateTyped(0), rateWords(5_00)]).toEqual(["0", "5%"]);
  });

  it("have a statement's day, with its year when it isn't this one", () => {
    expect(statementDay("2026-11-28", "2026-12-22")).toBe("28 November");
    expect(statementDay("2025-11-28", "2026-12-22")).toBe("28 November 2025");
  });
});

describe("the Budget's other words", () => {
  it("say a sum for a month", () => {
    expect(aMonth(3325_00, "USD")).toBe("$3,325 a month");
  });

  it.each([
    [0, 0, ["nothing changed yet"]],
    [1, 0, ["1 change"]],
    [2, 0, ["2 changes"]],
    [2, 1, ["2 changes", "1 more was to something gone from the plan"]],
    [1, 2, ["1 change", "2 more were to things gone from the plan"]],
    [0, 1, ["its change was to something gone from the plan"]],
    [0, 2, ["its 2 changes were to things gone from the plan"]],
  ])("say that a draft makes %i changes and lost %i", (changes, dropped, words) => {
    expect(changesWords({ changes, dropped })).toEqual(words);
  });
});
