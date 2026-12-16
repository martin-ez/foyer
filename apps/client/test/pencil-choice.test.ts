import { describe, expect, it, vi } from "vitest";
import { colours } from "../src/design/tokens";

async function freshChoice() {
  vi.resetModules();
  return await import("../src/ink/pencil-choice");
}

describe("what a pen does", () => {
  it("offers black, blue and red ink, in that order", async () => {
    const { inks, inkColours } = await freshChoice();
    expect(inkColours.map(({ name }) => name)).toEqual(["Black", "Blue", "Red"]);
    expect(inks).toEqual(
      [colours.black, colours.blue, colours.red].map((hex) => Number.parseInt(hex.slice(1), 16)),
    );
  });

  it("finds an ink by its name, in any case", async () => {
    const { inkNamed, inks } = await freshChoice();
    expect(inkNamed("blue")).toBe(inks[1]);
    expect(inkNamed("Red")).toBe(inks[2]);
    expect(inkNamed("green")).toBeUndefined();
    expect(inkNamed(null)).toBeUndefined();
  });
});
