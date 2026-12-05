import { defaultSpaceColour, isSpaceColour, spaceColours } from "@foyer/shared";
import { describe, expect, it } from "vitest";

describe("spaceColours", () => {
  it("names the eight colours in the order new spaces take them", () => {
    expect(spaceColours).toEqual([
      "terracotta",
      "sage",
      "berry",
      "slate",
      "ochre",
      "plum",
      "teal",
      "moss",
    ]);
  });
});

describe("isSpaceColour", () => {
  it("knows the palette's names", () => {
    for (const colour of spaceColours) expect(isSpaceColour(colour)).toBe(true);
  });

  it("knows no other name, an empty one or one in another case", () => {
    expect(isSpaceColour("")).toBe(false);
    expect(isSpaceColour("red")).toBe(false);
    expect(isSpaceColour("Sage")).toBe(false);
  });
});

describe("defaultSpaceColour", () => {
  it("gives the first colour when no space has one", () => {
    expect(defaultSpaceColour([])).toBe("terracotta");
  });

  it("gives the first colour no space uses yet", () => {
    expect(defaultSpaceColour(["terracotta", "berry"])).toBe("sage");
    expect(defaultSpaceColour(["sage", "terracotta", "berry", "slate"])).toBe("ochre");
  });

  it("gives the colour fewest spaces use once all eight are used, the earliest on a tie", () => {
    const all = [...spaceColours];

    expect(defaultSpaceColour(all)).toBe("terracotta");
    expect(defaultSpaceColour([...all, "terracotta", "sage"])).toBe("berry");
    expect(defaultSpaceColour([...all, ...all, "moss"])).toBe("terracotta");
  });

  it("ignores names not in the palette, such as the Inbox's empty one", () => {
    expect(defaultSpaceColour(["", "red", "terracotta"])).toBe("sage");
  });
});
