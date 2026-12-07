import { a4Portrait, weekPageSize } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { layoutFor, sizes, spacing } from "../src/design/tokens";
import { backCoverEdge, besideList, nextPageEdge, pageBarHeight } from "../src/page/beside-list";
import { deskMargin } from "../src/page/sheet-camera";

const iPad = layoutFor(1194, "iPad");
const desktop = layoutFor(1440, "web");
const phone = layoutFor(390, "web");
const pageTop = pageBarHeight + spacing.small;

describe("a page beside a list", () => {
  it("lays the list and a page as tall as the iPad allows side by side, in the middle", () => {
    const view = { width: 1194, height: 834 };
    const at = besideList(view, a4Portrait, iPad);
    const pageHeight = view.height - pageTop - iPad.margin;
    const listLeft = at.list.left + iPad.margin;
    const pageLeft = at.page.left + deskMargin;

    expect(at.list.width - iPad.margin * 2).toBe(sizes.besideList.list.iPad);
    expect(at.pageWidth).toBeCloseTo((pageHeight * a4Portrait.width) / a4Portrait.height);
    expect(pageLeft - (listLeft + sizes.besideList.list.iPad)).toBe(sizes.besideList.gap.iPad);
    expect(view.width - (pageLeft + at.pageWidth)).toBeCloseTo(listLeft);
    expect(at.page.width).toBeCloseTo(at.pageWidth + deskMargin * 2);
    expect(at.page.top + at.page.height - deskMargin).toBe(view.height - iPad.margin);
  });

  it("uses the desktop's list and space between them on the web", () => {
    const at = besideList({ width: 1440, height: 900 }, a4Portrait, desktop);
    const listRight = at.list.left + at.list.width - desktop.margin;

    expect(at.list.width - desktop.margin * 2).toBe(sizes.besideList.list.desktop);
    expect(at.page.left + deskMargin - listRight).toBe(sizes.besideList.gap.desktop);
  });

  it("never gives the list more than half the room, as on an iPad held upright", () => {
    const view = { width: 834, height: 1194 };
    const at = besideList(view, a4Portrait, layoutFor(834, "iPad"));

    expect(at.list.width - iPad.margin * 2).toBeCloseTo(at.pageWidth);
    expect(at.pageWidth).toBeCloseTo((834 - iPad.margin * 2 - sizes.besideList.gap.iPad) / 2);
  });

  it("makes a wide page as wide as the room left beside the list", () => {
    const view = { width: 1194, height: 834 };
    const at = besideList(view, weekPageSize, iPad);
    const room = view.width - iPad.margin * 2 - sizes.besideList.gap.iPad;

    expect(at.pageWidth).toBeCloseTo(room - sizes.besideList.list.iPad);
  });

  it("gives a page no room on a view that has none yet", () => {
    expect(besideList({ width: 0, height: 0 }, a4Portrait, iPad).pageWidth).toBe(0);
  });
});

describe("the next page's edge", () => {
  it("is the iPad's on the iPad, the desktop's on the web, and the phone's on a phone", () => {
    expect(nextPageEdge(iPad)).toBe(sizes.nextPage.edge.iPad);
    expect(nextPageEdge(desktop)).toBe(sizes.nextPage.edge.desktop);
    expect(nextPageEdge(phone)).toBe(sizes.nextPage.edge.phone);
  });
});

describe("a notebook's back cover's edge", () => {
  it("is the iPad's on the iPad, the desktop's on the web, and the phone's on a phone", () => {
    expect(backCoverEdge(iPad)).toBe(sizes.nextPage.cover.iPad);
    expect(backCoverEdge(desktop)).toBe(sizes.nextPage.cover.desktop);
    expect(backCoverEdge(phone)).toBe(sizes.nextPage.cover.phone);
  });
});
