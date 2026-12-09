import { a4Portrait, weekPageSize } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { layoutFor, sizes, spacing } from "../src/design/tokens";
import {
  backCoverEdge,
  besideList,
  deskBeside,
  deskHeightFor,
  nextPageEdge,
  pageBarHeight,
  pageSpread,
  spreadAmount,
  spreading,
} from "../src/page/beside-list";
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

  it("holds what's printed beside the page's left edge in its column, leaving the page where it lies", () => {
    const view = { width: 1194, height: 834 };
    const aside = deskMargin + 12;
    const plain = besideList(view, a4Portrait, iPad);
    const at = besideList(view, a4Portrait, iPad, aside);

    expect(at.pageWidth).toBe(plain.pageWidth);
    expect(at.list).toEqual(plain.list);
    expect(at.page.left + aside).toBe(plain.page.left + deskMargin);
    expect(at.page.width).toBeCloseTo(at.pageWidth + aside + deskMargin);
  });

  it("keeps the desk's margin beside the page when what's printed beside it needs less", () => {
    const view = { width: 1194, height: 834 };

    expect(besideList(view, a4Portrait, iPad, 4)).toEqual(besideList(view, a4Portrait, iPad));
  });

  it("keeps the desk's margin beside a page's left edge, or the room printed there needs when that's more", () => {
    expect(deskBeside()).toBe(deskMargin);
    expect(deskBeside(4)).toBe(deskMargin);
    expect(deskBeside(deskMargin + 20)).toBe(deskMargin + 20);
  });

  it("gives a page no room on a view that has none yet", () => {
    expect(besideList({ width: 0, height: 0 }, a4Portrait, iPad).pageWidth).toBe(0);
  });
});

describe("the desk under a page's bar", () => {
  it("is no taller than the page and its margins, so a shorter page lies right under its bar on an iPad held upright", () => {
    const view = { width: 834, height: 1194 };
    const at = besideList(view, a4Portrait, layoutFor(834, "iPad"));
    const desk = deskHeightFor(a4Portrait, at.pageWidth);
    const pageHeight = (at.pageWidth * a4Portrait.height) / a4Portrait.width;

    expect(desk).toBeCloseTo(pageHeight + deskMargin * 2);
    expect(desk).toBeLessThan(at.page.height - pageBarHeight);
  });

  it("takes all the room under the bar for a page as tall as the iPad allows, held sideways", () => {
    const view = { width: 1194, height: 834 };
    const at = besideList(view, a4Portrait, iPad);

    expect(deskHeightFor(a4Portrait, at.pageWidth)).toBeGreaterThanOrEqual(
      at.page.height - pageBarHeight,
    );
  });

  it("grows with the page as it spreads", () => {
    expect(deskHeightFor(a4Portrait, a4Portrait.width * 2)).toBeCloseTo(
      a4Portrait.height * 2 + deskMargin * 2,
    );
  });

  it("has no height for a page with no width yet", () => {
    expect(deskHeightFor(a4Portrait, 0)).toBe(0);
    expect(deskHeightFor({ width: 0, height: 0 }, 400)).toBe(0);
  });
});

describe("spreading a page beside a list to the whole width", () => {
  const view = { width: 1194, height: 834 };
  const spread = pageSpread(view, a4Portrait, iPad);
  const at = besideList(view, a4Portrait, iPad);

  it("runs from where the page lies beside the list to the view's margin and the next page's edge", () => {
    expect(spread.beside).toEqual({ left: at.page.left + deskMargin, width: at.pageWidth });
    expect(spread.whole.left).toBe(iPad.margin);
    expect(spread.whole.left + spread.whole.width).toBe(view.width - nextPageEdge(iPad));
    expect(spread.column).toEqual({ left: at.page.left, width: at.page.width });
    expect(spread.list).toEqual({ left: at.list.left, width: at.list.width });
  });

  it("starts from the page's width as it's fitted beside the list, in the middle of its column", () => {
    const narrower = pageSpread(view, a4Portrait, iPad, at.pageWidth - 40);

    expect(narrower.beside).toEqual({ left: spread.beside.left + 20, width: at.pageWidth - 40 });
  });

  it("has spread none of the way beside the list, all of it with the whole width, and no further", () => {
    const halfway = (spread.beside.width + spread.whole.width) / 2;

    expect(spreadAmount(spread, spread.beside.width)).toBe(0);
    expect(spreadAmount(spread, spread.beside.width - 50)).toBe(0);
    expect(spreadAmount(spread, halfway)).toBeCloseTo(0.5);
    expect(spreadAmount(spread, spread.whole.width)).toBe(1);
    expect(spreadAmount(spread, spread.whole.width * 2)).toBe(1);
  });

  it("has spread all the way once it's any wider, when the whole width is no wider than beside the list", () => {
    const room = { left: 0, width: 500 };
    const narrow = { beside: room, whole: room, column: room, wholeColumn: room, list: room };

    expect(spreadAmount(narrow, 500)).toBe(0);
    expect(spreadAmount(narrow, 501)).toBe(1);
  });

  it("lays the page's column where it lies beside the list before the page spreads", () => {
    const across = spreading(spread, 0, view.width);

    expect(across.page).toEqual(spread.column);
    expect(across.list.left).toBeCloseTo(spread.list.left);
    expect(across.list.width).toBe(spread.list.width);
    expect(across.edge).toEqual({ left: spread.beside.left + spread.beside.width, width: 0 });
  });

  it("grows the page's column with the page, and moves the list along with its left edge", () => {
    const narrower = pageSpread(view, a4Portrait, iPad, at.pageWidth - 40);
    const across = spreading(narrower, 0.5, view.width);
    const columnLeft = (narrower.column.left + narrower.whole.left - deskMargin) / 2;
    const pageLeft = (narrower.beside.left + narrower.whole.left) / 2;
    const pageWidth = (narrower.beside.width + narrower.whole.width) / 2;

    expect(across.page.left).toBeCloseTo(columnLeft);
    expect(across.page.width).toBeCloseTo(
      (narrower.column.width + narrower.whole.width + deskMargin * 2) / 2,
    );
    expect(pageLeft - across.page.left).toBeCloseTo(
      across.page.left + across.page.width - (pageLeft + pageWidth),
    );
    expect(across.list.left - narrower.list.left).toBeCloseTo(columnLeft - narrower.column.left);
    expect(across.edge.left).toBeCloseTo(pageLeft + pageWidth);
  });

  it("gives the page the whole width, with the list off the view and the next page's edge at the right", () => {
    const across = spreading(spread, 1, view.width);

    expect(across.page).toEqual({
      left: iPad.margin - deskMargin,
      width: spread.whole.width + deskMargin * 2,
    });
    expect(across.edge).toEqual({
      left: view.width - nextPageEdge(iPad),
      width: nextPageEdge(iPad),
    });
    expect(across.list.left + across.list.width - iPad.margin).toBeLessThanOrEqual(0);
  });
});

describe("spreading a page with what's printed beside its left edge to the whole width", () => {
  const view = { width: 1194, height: 834 };
  const aside = deskMargin + 20;
  const spread = pageSpread(view, a4Portrait, iPad, undefined, aside);
  const at = besideList(view, a4Portrait, iPad, aside);

  it("keeps the room it needs between the view's margin and the page, up to the next page's edge", () => {
    expect(spread.whole.left).toBe(iPad.margin + aside);
    expect(spread.whole.left + spread.whole.width).toBe(view.width - nextPageEdge(iPad));
  });

  it("starts from its column beside the list, which holds that room", () => {
    const across = spreading(spread, 0, view.width);

    expect(across.page).toEqual({ left: at.page.left, width: at.page.width });
    expect(spread.beside).toEqual({ left: at.page.left + aside, width: at.pageWidth });
  });

  it("keeps that room in the page's column as it spreads", () => {
    for (const amount of [0, 0.25, 0.5, 0.75, 1]) {
      const across = spreading(spread, amount, view.width);
      const pageLeft = spread.beside.left + (spread.whole.left - spread.beside.left) * amount;

      expect(pageLeft - across.page.left).toBeGreaterThanOrEqual(aside - 1e-9);
    }
  });

  it("lies in the middle of its column with the whole width, from the view's margin", () => {
    const across = spreading(spread, 1, view.width);

    expect(across.page).toEqual({ left: iPad.margin, width: spread.whole.width + aside * 2 });
    expect(across.edge.left).toBe(spread.whole.left + spread.whole.width);
  });

  it("keeps only the desk's margin where what's printed beside it needs less", () => {
    const small = pageSpread(view, a4Portrait, iPad, undefined, 4);
    const across = spreading(small, 1, view.width);

    expect(small.whole.left).toBe(iPad.margin + 4);
    expect(across.page).toEqual({
      left: small.whole.left - deskMargin,
      width: small.whole.width + deskMargin * 2,
    });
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
