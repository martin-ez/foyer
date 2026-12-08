import { a4Portrait } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { layoutFor, sizes, spacing } from "../src/design/tokens";
import { besideList } from "../src/page/beside-list";
import { undoPlace } from "../src/shell/undo-place";

const phone = { width: 390, height: 844 };
const iPad = { width: 1194, height: 834 };
const desktop = { width: 1280, height: 800 };

describe("where the message that offers Undo lies", () => {
  it("takes a phone's width, in from each side by the margin, above the capture button", () => {
    const layout = layoutFor(phone.width, "web");
    const place = undoPlace({ frame: phone, layout, keyboard: 0, list: null });
    const corner = sizes.captureCorner.phone;

    expect(place).toEqual({
      left: layout.margin,
      width: phone.width - layout.margin * 2,
      bottom: corner.bottom + sizes.capture.phone + spacing.medium,
    });
  });

  it("is never wider than the design draws it, in the middle of a wider phone's foot", () => {
    const frame = { width: 600, height: 900 };
    const place = undoPlace({
      frame,
      layout: layoutFor(frame.width, "web"),
      keyboard: 0,
      list: null,
    });

    expect(place.width).toBe(sizes.message.width);
    expect(place.left).toBe((frame.width - sizes.message.width) / 2);
  });

  it("stays above the keyboard", () => {
    const place = undoPlace({
      frame: phone,
      layout: layoutFor(phone.width, "web"),
      keyboard: 291,
      list: null,
    });

    expect(place.bottom).toBe(291 + spacing.small);
  });

  it("lies at the foot of the list on a wide screen, beside the capture button, never over the page", () => {
    const layout = layoutFor(iPad.width, "iPad");
    const { list, page } = besideList(iPad, a4Portrait, layout);
    const place = undoPlace({ frame: iPad, layout, keyboard: 0, list });
    const captureLeft = list.left + list.width - layout.margin - sizes.capture.wide;

    expect(place.left).toBe(list.left + layout.margin);
    expect(place.bottom).toBe(layout.margin);
    expect(place.left + place.width).toBeLessThan(captureLeft);
    expect(place.left + place.width).toBeLessThan(page.left);
  });

  it("narrows beside the capture button at the foot of a narrow list", () => {
    const layout = layoutFor(760, "web");
    const list = { left: 0, top: 0, width: 400, height: 900 };
    const place = undoPlace({ frame: { width: 760, height: 900 }, layout, keyboard: 0, list });

    expect(place.width).toBe(list.width - layout.margin * 2 - sizes.capture.wide - spacing.medium);
  });

  it("lies in the middle of a wide screen's foot without a list, clear of the capture button in the corner", () => {
    const layout = layoutFor(desktop.width, "web");
    const place = undoPlace({ frame: desktop, layout, keyboard: 0, list: null });
    const corner = sizes.captureCorner.desktop;

    expect(place.width).toBe(sizes.message.width);
    expect(place.left).toBe((desktop.width - sizes.message.width) / 2);
    expect(place.bottom).toBe(corner.bottom);
    expect(place.left + place.width).toBeLessThan(
      desktop.width - corner.right - sizes.capture.wide,
    );
  });
});
