import { spaceColours as palette } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { memberColours, neutralSpaceColour } from "../src/design/tokens";
import { colourChoices, spaceTabColour } from "../src/spaces/space-colours";

describe("spaceTabColour", () => {
  it("draws each colour in the palette apart from the others, the grey and members' colours", () => {
    const drawn = palette.map(spaceTabColour);

    expect(new Set([...drawn, neutralSpaceColour, ...memberColours]).size).toBe(15);
  });

  it("draws the Inbox's empty colour, and one the app doesn't know, neutral grey", () => {
    expect(spaceTabColour("")).toBe(neutralSpaceColour);
    expect(spaceTabColour("vermilion")).toBe(neutralSpaceColour);
  });
});

describe("colourChoices", () => {
  it("offers every colour in the palette's order, named as people read them", () => {
    expect(colourChoices.map(({ colour }) => colour)).toEqual([...palette]);
    expect(colourChoices.map(({ name }) => name)).toEqual([
      "Terracotta",
      "Sage",
      "Berry",
      "Slate",
      "Ochre",
      "Plum",
      "Teal",
      "Moss",
    ]);
  });
});
