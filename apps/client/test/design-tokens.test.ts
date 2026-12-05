import { describe, expect, it } from "vitest";
import { boxShadow, depth, layoutFor, textStyle } from "../src/design/tokens";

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

  it("writes an inset shadow, for a button pressed into the paper, as CSS does", () => {
    expect(boxShadow(depth.pressed)).toBe("inset 0px 2px 4px rgba(0, 0, 0, 0.45)");
  });

  it("writes none for something printed, which has no shadow", () => {
    expect(boxShadow(depth.printed)).toBe("none");
  });
});

describe("textStyle", () => {
  it("sets text in the look's family, weight, size and colour", () => {
    expect(
      textStyle({ family: "printed", weight: "semiBold", size: 14, colour: "strong" }),
    ).toEqual({
      fontFamily: "IBM Plex Sans Condensed",
      fontWeight: "600",
      fontSize: 14,
      color: "#3D3830",
    });
  });

  it("rounds a line height given as a multiple of the size to whole points", () => {
    const look = {
      family: "printed",
      weight: "medium",
      colour: "strong",
      lineHeight: 1.1,
    } as const;
    expect(textStyle({ ...look, size: 32 }).lineHeight).toBe(35);
    expect(textStyle({ ...look, size: 36 }).lineHeight).toBe(40);
  });

  it("spaces letters by a share of the size, and sets text in capitals when asked", () => {
    const style = textStyle({
      family: "printed",
      weight: "semiBold",
      size: 15,
      colour: "label",
      letterSpacing: 0.12,
      capitals: true,
    });
    expect(style.letterSpacing).toBeCloseTo(1.8);
    expect(style.textTransform).toBe("uppercase");
  });
});
