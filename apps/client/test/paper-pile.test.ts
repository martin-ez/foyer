import { describe, expect, it } from "vitest";
import { dayPageLine, paperOf, withPaper } from "../src/calendar/paper-pile";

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

describe("dayPageLine", () => {
  it("counts the day's events, then says it's written on or names the first", () => {
    expect(dayPageLine([], false)).toBe("No events");
    expect(dayPageLine(["Parents' evening"], false)).toBe("1 event · Parents' evening");
    expect(dayPageLine(["Gran staying", "Dentist"], false)).toBe("2 events · Gran staying");
    expect(dayPageLine(["Gran staying", "Dentist"], true)).toBe("2 events · written on");
    expect(dayPageLine([], true)).toBe("No events · written on");
  });
});
