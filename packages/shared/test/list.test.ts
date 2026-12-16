import { listLinePositionProblem, listLineProblem, textBlockLimit } from "@foyer/shared";
import { describe, expect, it } from "vitest";

describe("listLineProblem", () => {
  it("takes the Markdown a text block takes, an empty line's included", () => {
    for (const markdown of [
      "",
      "Seeds to buy",
      "# Spring planting",
      "### Saturday",
      "- Carrots",
      "  1. Second step",
      "Water **every** *other* ***day***",
      "\\# Not a heading",
    ]) {
      expect(listLineProblem(markdown)).toBe(null);
    }
  });

  it("refuses a line too long, with a line break, or with Markdown written another way", () => {
    expect(listLineProblem("a".repeat(textBlockLimit + 1))).toBe(
      "A line can't be longer than 10,000 characters.",
    );
    expect(listLineProblem("Carrots\nLeeks")).toBe("A line's text can't hold line breaks.");
    expect(listLineProblem("__Carrots__")).toBe(
      "A line's Markdown can only hold its type, bold and italic, with anything else escaped.",
    );
  });

  it("counts characters as code points", () => {
    expect(listLineProblem("🌱".repeat(textBlockLimit))).toBe(null);
  });
});

describe("listLinePositionProblem", () => {
  it("takes the positions an item takes", () => {
    for (const position of ["V", "0V", "Vz", "a1"])
      expect(listLinePositionProblem(position)).toBe(null);
  });

  it("refuses an empty position, one ending in 0 or one with other characters", () => {
    for (const position of ["", "V0", "V-", "x".repeat(1001)]) {
      expect(listLinePositionProblem(position)).toBe(
        "A line's position must be made of 0-9, A-Z and a-z, not end in 0, and be at most 1,000 characters.",
      );
    }
  });
});
