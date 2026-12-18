import { spaceColours as palette } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { memberColours, neutralSpaceColour } from "../src/design/tokens";
import {
  boundCornerColour,
  colourChoices,
  spaceCoverColour,
  spaceTabColour,
} from "../src/spaces/space-colours";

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

describe("spaceCoverColour", () => {
  it("draws a space's cover in its tab's colour, a shade darker, as the cards show it", () => {
    expect(spaceCoverColour("terracotta")).toBe("#B8643B");
    expect(spaceCoverColour("sage")).toBe("#688B5B");
    expect(spaceCoverColour("berry")).toBe("#9E3F46");
  });

  it("draws a cover neutral grey, a shade darker, for a colour the app doesn't know", () => {
    expect(spaceCoverColour("vermilion")).toBe(spaceCoverColour(""));
  });
});

describe("boundCornerColour", () => {
  it("draws the Budget's bound corners in its cover's colour, half as light", () => {
    expect(boundCornerColour("ochre")).toBe("#5F4C2C");
    expect(boundCornerColour("teal")).toBe("#163A39");
  });
});
