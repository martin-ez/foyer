import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { a4Portrait, pageMargin, readBlockMarkdown, weekPageSize } from "@foyer/shared";
import type { TextBlock, TextGroup } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { describe, expect, it } from "vitest";
import { weekDayColumns } from "../src/calendar/day-stickers";
import {
  blocksIn,
  describeText,
  groupBelow,
  groupMovedTo,
  groupsOn,
  groupWidthWithin,
  listMarkers,
  narrowestGroup,
  newGroupOnGuides,
  newGroupSpot,
  newGroupWidth,
  newTextSpot,
  showsWithin,
  widestGroup,
} from "../src/text/text-groups";

function group(id: string, values: Partial<TextGroup> = {}): TextGroup {
  return { id, pageId: "day:2026-11-21", x: 40, y: 40, width: 300, ...values } as TextGroup;
}

function block(id: string, order: string, markdown: string, groupId = "g"): TextBlock {
  return { id, groupId, order, markdown } as TextBlock;
}

const week = "week:2026-11-16";

const markersOf = (...markdown: string[]) => listMarkers(markdown.map(readBlockMarkdown));

describe("blocksIn", () => {
  it("puts a group's blocks in their order, settling equal orders by id", () => {
    const blocks = new Map(
      [
        block("c", "k", "C"),
        block("b", "V", "B"),
        block("a", "k", "A"),
        block("x", "a", "X", "h"),
      ].map((each) => [each.id, each]),
    );
    expect(blocksIn("g", blocks).map(({ id }) => id)).toEqual(["b", "a", "c"]);
  });
});

describe("groupsOn", () => {
  it("stacks a page's groups by when they were placed, settling equal times by id", () => {
    const groups = new Map(
      [
        group("b", { placedAt: timestampFromMs(1) }),
        group("c", { placedAt: timestampFromMs(2) }),
        group("a", { placedAt: timestampFromMs(1) }),
        group("x", { pageId: "day:2026-11-22" }),
      ].map((each) => [each.id, each]),
    );
    expect(groupsOn("day:2026-11-21", groups).map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("stacks the groups of the pages a page shows together by when they were placed", () => {
    const groups = new Map(
      [
        group("on Saturday", { placedAt: timestampFromMs(3) }),
        group("on the week", { pageId: week, placedAt: timestampFromMs(2) }),
        group("on Sunday", { pageId: "day:2026-11-22", placedAt: timestampFromMs(1) }),
        group("on Monday", { pageId: "day:2026-11-23", placedAt: timestampFromMs(0) }),
      ].map((each) => [each.id, each]),
    );
    expect(
      groupsOn([week, "day:2026-11-21", "day:2026-11-22"], groups).map(({ id }) => id),
    ).toEqual(["on Sunday", "on the week", "on Saturday"]);
  });
});

describe("listMarkers", () => {
  it("marks bulleted items with a bullet and numbers numbered ones along their level", () => {
    expect(
      markersOf(
        "# List",
        "1. One",
        "  - Nested",
        "  1. Nested one",
        "  1. Nested two",
        "1. Two",
        "Text",
        "1. One again",
      ),
    ).toEqual([null, "1.", "•", "1.", "2.", "2.", null, "1."]);
  });

  it("starts numbering again after a bulleted item at the same level", () => {
    expect(markersOf("1. One", "- Bullet", "1. One again")).toEqual(["1.", "•", "1."]);
  });
});

describe("describeText", () => {
  it("reads a group's blocks one a line, with list markers and without styles", () => {
    const blocks = [
      block("a", "V", "# Shopping"),
      block("b", "k", "- **Oat** milk"),
      block("c", "l", "1. Bread"),
    ];
    expect(describeText(blocks)).toBe("Shopping\n• Oat milk\n1. Bread");
  });
});

describe("newGroupSpot", () => {
  it("puts a new group at the tap, as wide as it can be up to its width", () => {
    expect(newGroupSpot({ x: 50, y: 120 }, a4Portrait)).toEqual({
      at: { x: 50, y: 120 },
      width: newGroupWidth,
    });
  });

  it("moves it left when it would run past the page's right margin", () => {
    const { at } = newGroupSpot({ x: 500, y: 120 }, a4Portrait);
    expect(at.x).toBe(a4Portrait.width - pageMargin - newGroupWidth);
  });
});

describe("newGroupOnGuides", () => {
  const writingWidth = a4Portrait.width - 72;

  it("starts new text at the left margin, on the row tapped, running to the right margin", () => {
    expect(newGroupOnGuides({ x: 300, y: 120 }, a4Portrait)).toEqual({
      at: { x: 36, y: 114 },
      width: writingWidth,
    });
    expect(newGroupOnGuides({ x: 40, y: 131.9 }, a4Portrait).at.y).toBe(114);
    expect(newGroupOnGuides({ x: 40, y: 132 }, a4Portrait).at.y).toBe(132);
  });

  it("keeps new text from the guides' first row to their last", () => {
    expect(newGroupOnGuides({ x: 40, y: 20 }, a4Portrait).at.y).toBe(96);
    expect(newGroupOnGuides({ x: 40, y: a4Portrait.height }, a4Portrait).at.y).toBe(780);
  });
});

describe("newTextSpot on guides", () => {
  it("puts text on a page whose text sits on its guides on them", () => {
    const tap = { x: 300, y: 200 };
    expect(newTextSpot("item:n", a4Portrait, [], tap, true)).toEqual({
      pageId: "item:n",
      ...newGroupOnGuides(tap, a4Portrait),
    });
  });
});

describe("newTextSpot", () => {
  const days = weekDayColumns("2026-11-16");
  const thursday = days[3]?.box ?? { x: 0, y: 0, width: 0, height: 0 };

  it("puts text typed in a day's column of a week on the day's page, at the same spot", () => {
    const tap = { x: thursday.x + 20, y: 300 };
    expect(newTextSpot(week, weekPageSize, days, tap)).toEqual({
      pageId: "day:2026-11-19",
      at: { x: 20, y: 300 },
      width: thursday.width - 2 * pageMargin,
    });
  });

  it("keeps text typed in a day's column within it", () => {
    const tap = { x: thursday.x + thursday.width - 10, y: 300 };
    const spot = newTextSpot(week, weekPageSize, days, tap);
    expect(spot.pageId).toBe("day:2026-11-19");
    expect(spot.at.x + spot.width).toBe(thursday.width - pageMargin);
  });

  it("puts text typed between the columns or in the band below on the week's page", () => {
    const inGap = { x: thursday.x - 4, y: 300 };
    const inBand = { x: 300, y: a4Portrait.height + 40 };
    for (const tap of [inGap, inBand]) {
      expect(newTextSpot(week, weekPageSize, days, tap)).toEqual({
        pageId: week,
        ...newGroupSpot(tap, weekPageSize),
      });
    }
  });
});

describe("showsWithin", () => {
  const column = { width: 270, height: a4Portrait.height };

  it("shows a group that starts within what shows of its page, even if it runs past it", () => {
    expect(showsWithin(group("g", { x: 200, width: 300 }), column)).toBe(true);
  });

  it("leaves out a group that starts past it", () => {
    expect(showsWithin(group("g", { x: 300 }), column)).toBe(false);
  });
});

describe("groupMovedTo", () => {
  const column = { width: 270, height: a4Portrait.height };

  it("moves a group by the distance it's dragged", () => {
    const moved = groupMovedTo(group("g", { x: 20, y: 100, width: 120 }), { x: 30, y: 50 }, column);
    expect(moved).toEqual({ x: 50, y: 150 });
  });

  it("keeps a day's group on its week within the day's column", () => {
    const shown = group("g", { x: 20, y: 100, width: 120 });
    expect(groupMovedTo(shown, { x: 400, y: 2000 }, column)).toEqual({
      x: 270 - 120,
      y: a4Portrait.height - 12,
    });
    expect(groupMovedTo(shown, { x: -100, y: -200 }, column)).toEqual({ x: 0, y: 0 });
  });

  it("keeps a group wider than the column at its left edge", () => {
    const wide = group("g", { x: 20, width: 300 });
    expect(groupMovedTo(wide, { x: 40, y: 0 }, column).x).toBe(0);
  });

  it("lands a group on a page's guides with its top on a row and its side on a column", () => {
    const note = group("g", { pageId: "item:n", x: 36, y: 96, width: 216 });
    expect(groupMovedTo(note, { x: 25, y: 44 }, a4Portrait, true)).toEqual({ x: 54, y: 132 });
    expect(groupMovedTo(note, { x: -8, y: -8 }, a4Portrait, true)).toEqual({ x: 36, y: 96 });
    expect(groupMovedTo(note, { x: 0, y: -10 }, a4Portrait, true)).toEqual({ x: 36, y: 78 });
  });

  it("keeps a group on a page's guides within the page, on the rows and columns that fit", () => {
    const full = group("g", { pageId: "item:n", x: 36, y: 96, width: a4Portrait.width - 72 });
    expect(groupMovedTo(full, { x: 200, y: 2000 }, a4Portrait, true)).toEqual({ x: 72, y: 816 });
    expect(groupMovedTo(full, { x: -200, y: -200 }, a4Portrait, true)).toEqual({ x: 0, y: 6 });
  });
});

describe("widestGroup", () => {
  const column = { width: 270, height: a4Portrait.height };

  it("reaches the right edge of what shows of the group's page", () => {
    expect(widestGroup(group("g", { x: 40, width: 120 }), column)).toBe(230);
  });

  it("keeps a group that already runs past it as wide as it is", () => {
    expect(widestGroup(group("g", { x: 40, width: 300 }), column)).toBe(300);
  });

  it("reaches the right margin of a page whose text sits on its guides", () => {
    const note = group("g", { pageId: "item:n", x: 54, width: 216 });
    expect(widestGroup(note, a4Portrait, true)).toBeCloseTo(a4Portrait.width - 36 - 54, 6);
  });
});

describe("groupWidthWithin", () => {
  const column = { width: 270, height: a4Portrait.height };

  it("widens a day's group on its week only up to the column's right edge", () => {
    const shown = group("g", { x: 40, width: 120 });
    expect(groupWidthWithin(shown, 180, column)).toBe(180);
    expect(groupWidthWithin(shown, 400, column)).toBe(270 - 40);
  });

  it("keeps a group that already runs past the column as wide, but lets it narrow", () => {
    const wide = group("g", { x: 40, width: 300 });
    expect(groupWidthWithin(wide, 360, column)).toBe(300);
    expect(groupWidthWithin(wide, 200, column)).toBe(200);
  });

  it("never makes a group narrower than the narrowest", () => {
    expect(groupWidthWithin(group("g"), 10, column)).toBe(narrowestGroup);
  });

  describe("on a page whose text sits on its guides", () => {
    const margin = a4Portrait.width - 36;
    const full = group("g", { pageId: "item:n", x: 36, width: margin - 36 });

    it("narrows a group by whole squares, to the column nearest where it's dragged", () => {
      expect(groupWidthWithin(full, full.width - 10, a4Portrait, true)).toBe(522);
      expect(groupWidthWithin(full, full.width - 15, a4Portrait, true)).toBe(504);
      expect(groupWidthWithin(full, 220, a4Portrait, true)).toBe(216);
      expect(groupWidthWithin(full, 226, a4Portrait, true)).toBe(234);
    });

    it("widens a group back to the right margin, and never past it", () => {
      const narrow = group("g", { pageId: "item:n", x: 36, width: 216 });
      expect(groupWidthWithin(narrow, 523, a4Portrait, true)).toBeCloseTo(margin - 36, 6);
      expect(groupWidthWithin(narrow, 900, a4Portrait, true)).toBeCloseTo(margin - 36, 6);
      expect(groupWidthWithin(narrow, 521, a4Portrait, true)).toBe(522);
    });

    it("brings a group that runs past the margin back within it", () => {
      const past = group("g", { pageId: "item:n", x: 100, width: 480 });
      expect(groupWidthWithin(past, 470, a4Portrait, true)).toBeCloseTo(margin - 100, 6);
    });

    it("keeps a group at least as wide as the narrowest, on a column", () => {
      expect(groupWidthWithin(full, 10, a4Portrait, true)).toBe(54);
    });
  });
});

describe("groupBelow", () => {
  it("finds the nearest group below on the same page", () => {
    const top = group("top", { y: 40 });
    const groups = [
      top,
      group("far", { y: 400 }),
      group("near", { y: 200 }),
      group("above", { y: 10 }),
      group("other", { y: 100, pageId: "day:2026-11-22" }),
    ];
    expect(groupBelow(top, groups)?.id).toBe("near");
    expect(groupBelow(group("far", { y: 400 }), groups)).toBe(null);
  });
});
