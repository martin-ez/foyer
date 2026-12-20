import { describe, expect, it } from "vitest";
import { budgetColumn } from "../src/budget/budget-column";
import { layoutFor, sizes } from "../src/design/tokens";
import { handleWidth } from "../src/text/handle-room";

const desktop = layoutFor(1440, "web");
const iPad = layoutFor(1194, "iPad");

describe("budgetColumn", () => {
  it("keeps the list as wide as the device's, with the breakdown's room beside it, in the middle", () => {
    const { list, breakdown, gap } = sizes.budget;
    for (const [width, layout, device] of [
      [1440, desktop, "desktop"],
      [1194, iPad, "iPad"],
    ] as const) {
      const column = budgetColumn(width, layout);
      const group = list[device] + gap[device] + breakdown[device];

      expect(column.width).toBe(list[device]);
      expect(column.left).toBeCloseTo((width - group) / 2);
      expect(column.breakdown.left).toBeCloseTo(column.left + list[device] + gap[device]);
      expect(column.breakdown.width).toBe(breakdown[device]);
    }
  });

  it("narrows the list and the breakdown's room alike where they don't fit, keeping the margins", () => {
    const width = 1000;
    const column = budgetColumn(width, desktop, handleWidth);
    const { list, breakdown, gap } = sizes.budget;
    const scale = column.width / list.desktop;

    expect(column.left).toBe(handleWidth);
    expect(column.left + column.width + gap.desktop + breakdown.desktop * scale).toBeCloseTo(
      width - desktop.margin,
    );
    expect(column.breakdown.left + column.breakdown.width).toBeCloseTo(width - desktop.margin);
  });

  it("never lays the list closer to the left edge than the room kept before it", () => {
    expect(budgetColumn(1260, desktop, handleWidth).left).toBeGreaterThanOrEqual(handleWidth);
    expect(budgetColumn(500, desktop, handleWidth).left).toBe(handleWidth);
  });
});
