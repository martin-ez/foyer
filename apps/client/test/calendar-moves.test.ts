import { describe, expect, it } from "vitest";
import {
  boxOnScreen,
  calendarMove,
  carried,
  dayUnder,
  gatheredSpan,
  onScreen,
  outMilliseconds,
  type Rect,
  unmoved,
} from "../src/calendar/calendar-moves";
import { paces } from "../src/design/tokens";

describe("calendarMove", () => {
  it("moves along to a later day, week or month, which comes in from the right", () => {
    expect(
      calendarMove({ span: "day", date: "2026-12-09" }, { span: "day", date: "2026-12-10" }, true),
    ).toEqual({ kind: "along", way: 1 });
    expect(
      calendarMove(
        { span: "week", date: "2026-12-09" },
        { span: "week", date: "2026-12-16" },
        true,
      ),
    ).toEqual({ kind: "along", way: 1 });
    expect(
      calendarMove(
        { span: "month", date: "2026-12-09" },
        { span: "month", date: "2027-01-09" },
        false,
      ),
    ).toEqual({ kind: "along", way: 1 });
  });

  it("moves along to an earlier one, as the Today button does from a later day", () => {
    expect(
      calendarMove({ span: "day", date: "2026-12-20" }, { span: "day", date: "2026-12-09" }, true),
    ).toEqual({ kind: "along", way: -1 });
  });

  it("doesn't move when the page stays, as when a month picks another of its days", () => {
    expect(
      calendarMove(
        { span: "month", date: "2026-12-09" },
        { span: "month", date: "2026-12-17" },
        true,
      ),
    ).toBeNull();
    expect(
      calendarMove(
        { span: "week", date: "2026-12-07" },
        { span: "week", date: "2026-12-13" },
        true,
      ),
    ).toBeNull();
  });

  it("moves in to a shorter span and out to a longer one on a wide screen", () => {
    expect(
      calendarMove({ span: "week", date: "2026-12-09" }, { span: "day", date: "2026-12-10" }, true),
    ).toEqual({ kind: "in" });
    expect(
      calendarMove(
        { span: "month", date: "2026-12-09" },
        { span: "week", date: "2026-12-09" },
        true,
      ),
    ).toEqual({ kind: "in" });
    expect(
      calendarMove(
        { span: "day", date: "2026-12-09" },
        { span: "month", date: "2026-12-09" },
        true,
      ),
    ).toEqual({ kind: "out" });
  });

  it("leaves laying and taking back a phone's papers to its pile", () => {
    expect(
      calendarMove(
        { span: "day", date: "2026-12-09" },
        { span: "week", date: "2026-12-09" },
        false,
      ),
    ).toBeNull();
    expect(
      calendarMove(
        { span: "day", date: "2026-12-09" },
        { span: "day", date: "2026-12-09", page: true },
        false,
      ),
    ).toBeNull();
    expect(
      calendarMove(
        { span: "month", date: "2026-12-09" },
        { span: "day", date: "2026-12-20" },
        false,
      ),
    ).toBeNull();
  });

  it("moves a phone's day page along, as its list does", () => {
    expect(
      calendarMove(
        { span: "day", date: "2026-12-09", page: true },
        { span: "day", date: "2026-12-08", page: true },
        false,
      ),
    ).toEqual({ kind: "along", way: -1 });
  });
});

describe("outMilliseconds", () => {
  it("takes the whole time from rest, and less the further a finger took the paper", () => {
    expect(outMilliseconds(0)).toBe(paces.alongOut.duration);
    expect(outMilliseconds(0.5)).toBe(paces.alongOut.duration / 2);
  });

  it("never leaves in a jump", () => {
    expect(outMilliseconds(1)).toBeGreaterThan(0);
    expect(outMilliseconds(0.95)).toBe(outMilliseconds(1));
  });
});

const middle = ({ x, y, width, height }: Rect) => ({ x: x + width / 2, y: y + height / 2 });

function placed(rest: Rect, moved: { x: number; y: number; scale: number }, at: Rect) {
  const around = middle(rest);
  const point = middle(at);
  return {
    x: around.x + moved.x + moved.scale * (point.x - around.x),
    y: around.y + moved.y + moved.scale * (point.y - around.y),
    width: at.width * moved.scale,
    height: at.height * moved.scale,
  };
}

describe("carried", () => {
  const page: Rect = { x: 600, y: 50, width: 600, height: 800 };
  const column: Rect = { x: 370, y: 220, width: 150, height: 480 };

  it("starts a view growing out of a day's box, as large as fits in it, in its middle", () => {
    const moved = carried(page, page, column);
    expect(moved.scale).toBeCloseTo(0.25);
    const at = placed(page, moved, page);
    expect(at.x).toBeCloseTo(middle(column).x);
    expect(at.y).toBeCloseTo(middle(column).y);
    expect(at.width).toBeLessThanOrEqual(column.width);
    expect(at.height).toBeLessThanOrEqual(column.height);
  });

  it("starts a longer span with its day lying where the shorter span's page was", () => {
    const week: Rect = { x: 0, y: 135, width: 1194, height: 700 };
    const moved = carried(week, column, page);
    expect(moved.scale).toBeCloseTo(800 / 480);
    const at = placed(week, moved, column);
    expect(at.x).toBeCloseTo(middle(page).x);
    expect(at.y).toBeCloseTo(middle(page).y);
    expect(at.height).toBeCloseTo(page.height);
  });

  it("leaves a view at rest when a box has no size", () => {
    expect(carried(page, page, { x: 10, y: 10, width: 0, height: 0 })).toEqual(unmoved);
  });
});

describe("onScreen", () => {
  it("finds a day's box on a page fitted at the foot of its paper, under its bars", () => {
    const paper: Rect = { x: 0, y: 135, width: 1194, height: 700 };
    const fitted = { width: 980, left: 55, top: 24, deskHeight: 640 };
    const size = { width: 1960, height: 1200 };
    expect(onScreen(paper, fitted, size, { x: 560, y: 0, width: 270, height: 840 })).toEqual({
      x: 55 + 280,
      y: 135 + 60 + 24,
      width: 135,
      height: 420,
    });
  });
});

describe("gatheredSpan", () => {
  it("gathers a day into its week, and a week into its month", () => {
    expect(gatheredSpan("day")).toBe("week");
    expect(gatheredSpan("week")).toBe("month");
  });

  it("gathers a month into nothing", () => {
    expect(gatheredSpan("month")).toBeNull();
  });
});

describe("dayUnder", () => {
  const days = [
    { date: "2026-12-14", box: { x: 0, y: 0, width: 100, height: 200 } },
    { date: "2026-12-15", box: { x: 100, y: 0, width: 100, height: 200 } },
    { date: "2026-12-16", box: { x: 0, y: 200, width: 100, height: 200 } },
  ];

  it("finds the day whose box holds the point", () => {
    expect(dayUnder(days, { x: 150, y: 50 })?.date).toBe("2026-12-15");
    expect(dayUnder(days, { x: 20, y: 380 })?.date).toBe("2026-12-16");
  });

  it("finds the day nearest a point between or beside the boxes", () => {
    expect(dayUnder(days, { x: 180, y: 260 })?.date).toBe("2026-12-15");
    expect(dayUnder(days, { x: -40, y: 390 })?.date).toBe("2026-12-16");
  });

  it("finds none on a page with no days", () => {
    expect(dayUnder([], { x: 10, y: 10 })).toBeNull();
  });
});

describe("boxOnScreen", () => {
  it("finds a box of a page where the page lies on the screen, at its scale", () => {
    const shown: Rect = { x: 40, y: 100, width: 300, height: 450 };
    const size = { width: 600, height: 900 };
    expect(boxOnScreen(shown, size, { x: 100, y: 200, width: 80, height: 60 })).toEqual({
      x: 90,
      y: 200,
      width: 40,
      height: 30,
    });
  });

  it("finds it with no size on a page with no width", () => {
    const shown: Rect = { x: 40, y: 100, width: 300, height: 450 };
    expect(
      boxOnScreen(shown, { width: 0, height: 0 }, { x: 10, y: 10, width: 5, height: 5 }),
    ).toEqual({ x: 40, y: 100, width: 0, height: 0 });
  });
});
