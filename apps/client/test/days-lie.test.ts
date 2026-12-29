import { addDays } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { daysAround, daysLie, wordsStayIn } from "../src/calendar/days-lie";
import { trackAt } from "../src/design/moved-look";

const nine = Array.from({ length: 9 }, (_, index) => addDays("2027-01-10", index));

function lying(
  from: number,
  {
    early = {},
    lasting = [],
  }: {
    early?: Record<string, number>;
    lasting?: { id: string; first: string; last: string }[];
  } = {},
) {
  const days = nine.map((day) => ({ day, firstHour: early[day] ?? 7 }));
  return daysLie({ days, lasting }, from, (_, lanes) => 50 + lanes * 10);
}

describe("daysLie", () => {
  it("starts at 7:00, or when the first of what's in sight does", () => {
    const early = { "2027-01-14": 5 };
    expect(lying(3, { early }).firstHour).toBe(5);
    expect(lying(4, { early }).firstHour).toBe(5);
    expect(lying(5, { early }).firstHour).toBe(7);
  });

  it("has room above the hours for the days in sight alone", () => {
    const lasting = [
      { id: "trip", first: "2027-01-11", last: "2027-01-13" },
      { id: "painters", first: "2027-01-13", last: "2027-01-14" },
    ];
    expect(lying(3, { lasting }).tall).toBe(70);
    expect(lying(4, { lasting }).tall).toBe(60);
    expect(lying(6, { lasting }).tall).toBe(50);
  });

  it("gives the bars in sight the first lanes", () => {
    const lasting = [
      { id: "trip", first: "2027-01-11", last: "2027-01-13" },
      { id: "painters", first: "2027-01-13", last: "2027-01-17" },
    ];
    const lanes = (from: number) =>
      lying(from, { lasting }).bars.map(({ date, lane }) => [date.id, lane]);
    expect(lanes(1)).toEqual([
      ["trip", 0],
      ["painters", 1],
    ]);
    expect(lanes(4)).toEqual([
      ["trip", 1],
      ["painters", 0],
    ]);
  });
});

describe("daysAround", () => {
  it("draws the three in sight first, then three more on each side", () => {
    expect(daysAround(10, null)).toEqual([10, 13]);
    expect(daysAround(10, 10)).toEqual([7, 16]);
  });

  it("keeps what's drawn until there's time for the days further on", () => {
    expect(daysAround(13, 10)).toEqual([7, 16]);
    expect(daysAround(8, 10)).toEqual([7, 16]);
  });

  it("starts again with the three in sight far from what's drawn", () => {
    expect(daysAround(40, 10)).toEqual([40, 43]);
  });
});

describe("wordsStayIn", () => {
  const words = wordsStayIn({ from: 10, left: 3, width: 297 }, 100, 40);

  it("leaves a name at the start of its bar while that's in sight", () => {
    expect(trackAt(words, 8)).toBe(0);
    expect(trackAt(words, 10)).toBe(0);
  });

  it("keeps it at the edge of the days once its bar starts before them", () => {
    expect(trackAt(words, 11)).toBeCloseTo(97);
    expect(trackAt(words, 12)).toBeCloseTo(197);
  });

  it("stops before the end of its bar", () => {
    expect(trackAt(words, 12.9)).toBeCloseTo(257);
    expect(trackAt(words, 14)).toBeCloseTo(257);
  });
});
