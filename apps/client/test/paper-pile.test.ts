import { describe, expect, it } from "vitest";
import {
  cardAt,
  cardPlaces,
  dayPageLine,
  paperOf,
  pileOf,
  withPaper,
} from "../src/calendar/paper-pile";
import { pile } from "../src/design/tokens";

describe("paperOf and withPaper", () => {
  it("read the paper over the list from the view, and lay one on the same day", () => {
    expect(paperOf({ span: "day", date: "2026-12-04" })).toBeNull();
    expect(paperOf({ span: "day", date: "2026-12-04", page: true })).toBe("page");
    expect(paperOf({ span: "week", date: "2026-12-04" })).toBe("week");
    expect(paperOf({ span: "month", date: "2026-12-04" })).toBe("month");

    const view = { span: "week", date: "2026-12-04" } as const;
    expect(withPaper(view, "page")).toEqual({ span: "day", date: "2026-12-04", page: true });
    expect(withPaper(view, "month")).toEqual({ span: "month", date: "2026-12-04" });
    expect(withPaper(view, null)).toEqual({ span: "day", date: "2026-12-04" });
  });
});

describe("pileOf", () => {
  it("holds the papers that lie nowhere else, the day's page in front", () => {
    expect(pileOf(null)).toEqual(["page", "week", "month"]);
    expect(pileOf("week")).toEqual(["page", "month"]);
    expect(pileOf("page", "month")).toEqual(["week"]);
  });
});

describe("cardPlaces", () => {
  it("lays the cards in the corner, turned, each behind showing more of itself", () => {
    const places = cardPlaces(3, 390, false);

    expect(places.map(({ left }) => left)).toEqual(pile.slots.map(({ left }) => left));
    expect(places.every(({ width }) => width === pile.card.width)).toBe(true);
    expect(cardPlaces(2, 390, false)).toEqual(places.slice(0, 2));
  });

  it("fans three cards across the width, the middle one higher, and lifts the one held", () => {
    const places = cardPlaces(3, 390, true);
    const across = (390 - 2 * pile.fanned.inset - 2 * pile.fanned.gap) / 3;

    expect(places.map(({ left }) => left)).toEqual([
      pile.fanned.inset,
      pile.fanned.inset + across + pile.fanned.gap,
      pile.fanned.inset + 2 * (across + pile.fanned.gap),
    ]);
    expect(places.map(({ shows }) => shows)).toEqual([
      pile.fanned.shows,
      pile.fanned.middle,
      pile.fanned.shows,
    ]);
    expect(cardPlaces(3, 390, true, 2)[2]?.shows).toBe(pile.fanned.lifted);
  });

  it("fans two cards in the middle", () => {
    const [first, second] = cardPlaces(2, 390, true);

    expect(first && second && first.left + (second.left + second.width) - 390).toBeCloseTo(0);
  });
});

describe("cardAt", () => {
  it("finds the fanned card nearest a finger, past the edges too", () => {
    const places = cardPlaces(3, 390, true);

    expect(cardAt(0, places)).toBe(0);
    expect(cardAt(195, places)).toBe(1);
    expect(cardAt(400, places)).toBe(2);
    expect(cardAt(100, [])).toBeNull();
  });
});

describe("dayPageLine", () => {
  it("counts the day's events, then says it's written on or names the first", () => {
    expect(dayPageLine([], false)).toBe("No events");
    expect(dayPageLine(["Parents' evening"], false)).toBe("1 event · Parents' evening");
    expect(dayPageLine(["Gran staying", "Dentist"], false)).toBe("2 events · Gran staying");
    expect(dayPageLine(["Gran staying", "Dentist"], true)).toBe("2 events · written on");
    expect(dayPageLine([], true)).toBe("No events · written on");
  });
});
