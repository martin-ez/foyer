import { a4Portrait, dayColumn, monthPageSize } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { dayBesideMonthWidth, monthHeightByWidth } from "../src/calendar/month-layout";
import { deskMargin, openingCamera } from "../src/page/sheet-camera";

describe("a month as wide as the room", () => {
  const month = monthPageSize("2026-12");

  it("is as tall as the month's page fitted by its width, with the desk's margin around it", () => {
    const height = monthHeightByWidth(390, month);
    const camera = openingCamera({ width: 390, height }, month, "width");

    expect(camera.y).toBeCloseTo(deskMargin);
    expect(camera.y + month.height * camera.scale + deskMargin).toBeCloseTo(height);
  });

  it("takes only its margins where there's no room for the page", () => {
    expect(monthHeightByWidth(10, month)).toBe(deskMargin * 2);
  });
});

describe("a day beside a month on a desktop", () => {
  it("shows the day page's left column, with the page as tall as the desk", () => {
    const aside = 44;
    const width = dayBesideMonthWidth(800, a4Portrait, aside);
    const camera = openingCamera({ width, height: 800, aside }, a4Portrait, "height");

    expect(camera.x).toBe(aside);
    expect(camera.x + dayColumn.width * camera.scale).toBeCloseTo(width);
    expect(a4Portrait.height * camera.scale).toBeCloseTo(800 - deskMargin * 2);
  });

  it("takes only the room beside it where there's no room for the page", () => {
    expect(dayBesideMonthWidth(10, a4Portrait, 44)).toBe(44);
  });
});
