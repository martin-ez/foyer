import { afterEach, describe, expect, it } from "vitest";
import { addGround, type Box, placeAt } from "../src/calendar/day-grounds";

const removes: (() => void)[] = [];
afterEach(() => {
  for (const remove of removes.splice(0)) remove();
});

const elementIn = (box: Box) => ({ getBoundingClientRect: () => box }) as unknown as HTMLElement;

function fiveDaysWithTheMiddleThreeInSight() {
  const within = { current: elementIn({ left: 100, right: 400, top: 200, bottom: 800 }) };
  for (let index = 0; index < 5; index++) {
    const across = { left: index * 100, right: (index + 1) * 100 };
    const day = `2027-01-1${index}`;
    const heading = elementIn({ ...across, top: 100, bottom: 200 });
    removes.push(addGround({ over: "heading", day, element: heading, within }));
    const element = elementIn({ ...across, top: -150, bottom: 1050 });
    const hours = { over: "hours", day, element, firstHour: 0, hourTall: 50, within } as const;
    removes.push(addGround({ ...hours, scroll: () => null }));
  }
}

describe("the places of days when only some are in sight", () => {
  it("are those of the days in sight", () => {
    fiveDaysWithTheMiddleThreeInSight();
    expect(placeAt({ x: 150, y: 150 })).toEqual({ over: "heading", day: "2027-01-11" });
    expect(placeAt({ x: 350, y: 250 })).toEqual({ over: "hours", day: "2027-01-13", at: 480 });
  });

  it("are none where a day is out of sight", () => {
    fiveDaysWithTheMiddleThreeInSight();
    expect(placeAt({ x: 50, y: 150 })).toBeNull();
    expect(placeAt({ x: 450, y: 250 })).toBeNull();
  });

  it("are the closest day in sight for something held past the edge", () => {
    fiveDaysWithTheMiddleThreeInSight();
    expect(placeAt({ x: 450, y: 250 }, true)).toEqual({
      over: "hours",
      day: "2027-01-13",
      at: 480,
    });
  });

  it("are never the hours that are cut off above the ones in sight", () => {
    fiveDaysWithTheMiddleThreeInSight();
    expect(placeAt({ x: 150, y: 90 }, true)).toEqual({ over: "hours", day: "2027-01-11", at: 420 });
  });
});
