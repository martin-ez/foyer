import { describe, expect, it } from "vitest";
import { boxShadow, depth, layoutFor } from "../src/design/tokens";

describe("layoutFor", () => {
  it("lays a window narrower than 700 points out as a phone, in the iPad app and on the web", () => {
    for (const app of ["iPad", "web"] as const) {
      expect(layoutFor(699, app)).toEqual({
        device: "phone",
        wide: false,
        margin: 20,
        titleSize: 32,
      });
    }
  });

  it("lays a window 700 points wide or more out as the iPad in the iPad app", () => {
    expect(layoutFor(700, "iPad")).toEqual({
      device: "iPad",
      wide: true,
      margin: 26,
      titleSize: 36,
    });
    expect(layoutFor(1194, "iPad")).toEqual({
      device: "iPad",
      wide: true,
      margin: 26,
      titleSize: 36,
    });
  });

  it("lays a window 700 points wide or more out as a desktop on the web", () => {
    expect(layoutFor(700, "web")).toEqual({
      device: "desktop",
      wide: true,
      margin: 32,
      titleSize: 36,
    });
  });
});

describe("boxShadow", () => {
  it("writes each shadow as CSS does, in order", () => {
    expect(boxShadow(depth.stuck)).toBe(
      "0px 0.5px 0px rgba(60, 48, 30, 0.22), 0px 2px 5px rgba(60, 48, 30, 0.14)",
    );
  });

  it("writes none for something printed, which has no shadow", () => {
    expect(boxShadow(depth.printed)).toBe("none");
  });
});
