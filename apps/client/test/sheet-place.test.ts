import { a4Portrait } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { layoutFor, sizes, spacing } from "../src/design/tokens";
import { besideList } from "../src/page/beside-list";
import { pulledAway, sheetPlace } from "../src/shell/sheet-place";

const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const phone = { width: 390, height: 844 };
const iPad = { width: 1194, height: 834 };

describe("where a sheet lies", () => {
  it("takes a phone's width at its foot, just in from each side and above the home indicator", () => {
    const insets = { top: 47, right: 0, bottom: 34, left: 0 };
    const place = sheetPlace({
      layer: phone,
      layout: layoutFor(phone.width, "web"),
      width: "capture",
      keyboard: 0,
      insets,
      list: null,
    });

    expect(place).toEqual({
      left: spacing.small,
      width: phone.width - spacing.small * 2,
      bottom: insets.bottom + spacing.small,
      maxHeight: phone.height - insets.bottom - spacing.small - insets.top - spacing.small,
    });
  });

  it("stays above a phone's keyboard, as the capture does while someone types", () => {
    const place = sheetPlace({
      layer: phone,
      layout: layoutFor(phone.width, "web"),
      width: "capture",
      keyboard: 291,
      insets: { ...noInsets, bottom: 34 },
      list: null,
    });

    expect(place.bottom).toBe(291 + spacing.small);
  });

  it("lies at the foot of the list on a wide screen, as wide as the list allows, never over the page", () => {
    const layout = layoutFor(iPad.width, "iPad");
    const { list, page } = besideList(iPad, a4Portrait, layout);
    const place = sheetPlace({
      layer: iPad,
      layout,
      width: "capture",
      keyboard: 0,
      insets: noInsets,
      list,
    });

    expect(place.left).toBe(list.left + layout.margin);
    expect(place.width).toBe(sizes.sheet.capture);
    expect(place.left + place.width).toBeLessThan(page.left);
    expect(place.bottom).toBe(layout.margin);
  });

  it("is no wider than the list it lies over", () => {
    const view = { width: 834, height: 1194 };
    const layout = layoutFor(view.width, "iPad");
    const { list } = besideList(view, a4Portrait, layout);
    const place = sheetPlace({
      layer: view,
      layout,
      width: "capture",
      keyboard: 0,
      insets: noInsets,
      list,
    });

    expect(place.width).toBe(list.width - layout.margin * 2);
  });

  it("lies in the middle of a wide screen's foot with no list beside a page, as on Today", () => {
    const desktop = { width: 1440, height: 900 };
    const layout = layoutFor(desktop.width, "web");
    const place = sheetPlace({
      layer: desktop,
      layout,
      width: "question",
      keyboard: 0,
      insets: noInsets,
      list: null,
    });

    expect(place.width).toBe(sizes.sheet.question);
    expect(place.left).toBe((desktop.width - sizes.sheet.question) / 2);
    expect(place.bottom).toBe(layout.margin);
  });

  it("rises above the iPad's keyboard on a wide screen too", () => {
    const place = sheetPlace({
      layer: iPad,
      layout: layoutFor(iPad.width, "iPad"),
      width: "capture",
      keyboard: 400,
      insets: noInsets,
      list: null,
    });

    expect(place.bottom).toBe(400 + spacing.small);
    expect(place.maxHeight).toBe(
      iPad.height - 400 - spacing.small - layoutFor(iPad.width, "iPad").margin,
    );
  });
});

describe("pulling a sheet down", () => {
  it("lets it go once pulled down a third of its height, and springs it back before", () => {
    expect(pulledAway(100, 200, 0)).toBe(true);
    expect(pulledAway(40, 200, 0)).toBe(false);
  });

  it("lets it go when flicked down, and springs it back when flicked up, however far it was pulled", () => {
    expect(pulledAway(10, 200, 0.8)).toBe(true);
    expect(pulledAway(150, 200, -0.8)).toBe(false);
  });

  it("springs back a sheet not measured yet", () => {
    expect(pulledAway(100, 0, 0)).toBe(false);
  });
});
