import { describe, expect, it } from "vitest";
import {
  boxShadow,
  cardShadow,
  cards,
  cardTextStyle,
  colours,
  depth,
  feltOn,
  layoutFor,
  memberColours,
  notebookPrint,
  seeThrough,
  shaded,
  sheetEdges,
  textLooks,
  textStyle,
  travelPace,
  turnedPages,
} from "../src/design/tokens";

describe("seeThrough", () => {
  it("lays a share of a colour over what's under it", () => {
    expect(seeThrough("#C46A3F", 0.55)).toBe("rgba(196, 106, 63, 0.55)");
    expect(seeThrough("#2f7a78", 1)).toBe("rgba(47, 122, 120, 1)");
  });
});

describe("travelPace", () => {
  it("brings a page or view in coming to rest, and takes it away quicker, gone at speed", () => {
    const coming = travelPace("in", false);
    const going = travelPace("out", false);
    expect(coming.curve).toBe("arrive");
    expect(going.curve).toBe("leave");
    expect(going.duration).toBeLessThan(coming.duration);
  });

  it("dissolves evenly, the same either way, with Reduce Motion on", () => {
    expect(travelPace("in", true).curve).toBe("even");
    expect(travelPace("out", true)).toEqual(travelPace("in", true));
  });
});

describe("feltOn", () => {
  it("taps on a phone, on the web", () => {
    expect(feltOn("phone", "web")).toBe(true);
  });

  it("gives no taps on an iPad, even laid out as a phone, nor on a desktop", () => {
    expect(feltOn("phone", "iPad")).toBe(false);
    expect(feltOn("iPad", "iPad")).toBe(false);
    expect(feltOn("desktop", "web")).toBe(false);
  });
});

describe("layoutFor", () => {
  it("lays a window narrower than 700 points out as a phone, in the iPad app and on the web", () => {
    for (const app of ["iPad", "web"] as const) {
      expect(layoutFor(699, app)).toEqual({
        device: "phone",
        wide: false,
        margin: 20,
        titleSize: 24,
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

  it("writes a shadow's spread, as the shade along a page's bound edge has", () => {
    expect(boxShadow(depth.binding)).toBe("inset 48px 0px 48px -48px rgba(60, 48, 30, 0.16)");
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

describe("cardTextStyle", () => {
  it("sets a card's text at its size times how much wider or narrower the card is", () => {
    const look = { family: "printed", weight: "regular", size: 12, colour: "label" } as const;
    expect(cardTextStyle(look, 1.5).fontSize).toBe(18);
    expect(cardTextStyle(look, 0.5).fontSize).toBe(6);
  });

  it("never sets text smaller than its least size, however narrow the card", () => {
    const look = {
      family: "printed",
      weight: "regular",
      size: 12,
      colour: "label",
      least: 10,
    } as const;
    expect(cardTextStyle(look, 0.5).fontSize).toBe(10);
    expect(cardTextStyle(look, 0.9).fontSize).toBeCloseTo(10.8);
  });
});

describe("cardShadow", () => {
  it("draws the edge of each sheet under a card a point further out, the rule's colour and the shade's by turns, over its shadow", () => {
    expect(cardShadow(3)).toBe(
      [
        `1px 1px 0px ${colours.rule}`,
        `2px 2px 0px ${colours.shade}`,
        `3px 3px 0px ${colours.rule}`,
        boxShadow(cards.shadow),
      ].join(", "),
    );
  });

  it("draws only its shadow under a card with no sheets", () => {
    expect(cardShadow(0)).toBe(boxShadow(cards.shadow));
  });
});

describe("sheetEdges", () => {
  it("draws the edge of each sheet a step further than the one above it, nearest first", () => {
    expect(sheetEdges(2, { x: 0, y: 2 })).toEqual([
      { x: 0, y: 2, blur: 0, colour: colours.rule },
      { x: 0, y: 4, blur: 0, colour: colours.shade },
    ]);
  });

  it("draws no edges for no sheets", () => {
    expect(sheetEdges(0, { x: 1, y: 1 })).toEqual([]);
    expect(sheetEdges(-2, { x: 1, y: 1 })).toEqual([]);
  });
});

describe("turnedPages", () => {
  it("draws the edge of each page turned before a notebook's page a point further left, the rule's colour and the shade's by turns", () => {
    expect(turnedPages(2)).toEqual([
      { x: -1, y: 0, blur: 0, colour: colours.rule },
      { x: -2, y: 0, blur: 0, colour: colours.shade },
    ]);
  });

  it("draws the edges of seven pages at most, however many are turned", () => {
    expect(turnedPages(30)).toHaveLength(notebookPrint.bound.edges);
    expect(turnedPages(0)).toEqual([]);
  });
});

describe("memberColours", () => {
  it("are six colours, each different", () => {
    expect(new Set(memberColours).size).toBe(6);
  });

  it("each read with a member's initial on them, at a contrast of at least 4.5 to 1", () => {
    const ink = colours[textLooks.initial.colour];
    for (const colour of memberColours) expect(contrast(colour, ink)).toBeGreaterThanOrEqual(4.5);
  });
});

function contrast(one: string, other: string): number {
  const [lighter, darker] = [luminance(one), luminance(other)].sort((a, b) => b - a) as [
    number,
    number,
  ];
  return (lighter + 0.05) / (darker + 0.05);
}

function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

describe("shaded", () => {
  it("darkens each channel of a colour by the share of black laid over it", () => {
    expect(shaded("#C46A3F", 0.06)).toBe("#B8643B");
    expect(shaded("#FFFFFF", 0.5)).toBe("#808080");
  });

  it("leaves a colour as it is with no black over it", () => {
    expect(shaded("#4a90c8", 0)).toBe("#4A90C8");
  });
});
