import { dayPageId, itemPageId, monthPageId, weekPageId } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { keptPages, recentPagesKept } from "../src/sync/kept-pages";

const wednesday = "2026-11-25";

function kept(known: Partial<Parameters<typeof keptPages>[0]> = {}) {
  return keptPages({ today: wednesday, opened: new Map(), ...known });
}

describe("the pages whose ink a device keeps", () => {
  it("keeps this month's page, this week's and next week's pages, and their days", () => {
    const days = Array.from({ length: 14 }, (_, day) =>
      dayPageId(`2026-${day < 8 ? `11-${23 + day}` : `12-0${day - 7}`}`),
    );

    expect([...kept()].sort()).toEqual(
      [monthPageId("2026-11"), weekPageId("2026-11-23"), weekPageId("2026-11-30"), ...days].sort(),
    );
  });

  it("keeps the pages opened most recently on the device, up to a limit", () => {
    const opened = new Map(
      Array.from({ length: recentPagesKept + 1 }, (_, index) => [
        itemPageId(`019a8f4e-5c00-7000-8000-${String(index).padStart(12, "0")}`),
        1_000 + index,
      ]),
    );
    const oldest = itemPageId(`019a8f4e-5c00-7000-8000-${"0".repeat(12)}`);

    const pageIds = kept({ opened });

    expect(pageIds.has(oldest)).toBe(false);
    expect([...opened.keys()].filter((pageId) => pageIds.has(pageId))).toHaveLength(
      recentPagesKept,
    );
  });

  it("moves on with the date", () => {
    const pageIds = kept({ today: "2026-12-07" });

    expect(pageIds.has(monthPageId("2026-12"))).toBe(true);
    expect(pageIds.has(monthPageId("2026-11"))).toBe(false);
    expect(pageIds.has(dayPageId(wednesday))).toBe(false);
    expect(pageIds.has(dayPageId("2026-12-20"))).toBe(true);
  });
});
