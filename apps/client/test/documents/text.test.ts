import { describe, expect, it } from "vitest";
import { coloursIn } from "../../src/documents/design/colours";
import { type TextKind, textIn } from "../../src/documents/design/tokens";

describe("textIn", () => {
  it("grows every kind of words, and the room between their lines, by the same", () => {
    const usual = textIn(coloursIn(false), 1);
    const large = textIn(coloursIn(false), 1.5);
    for (const kind of Object.keys(usual) as TextKind[]) {
      expect(Number(large[kind].fontSize) / Number(usual[kind].fontSize)).toBeCloseTo(1.5);
      expect(Number(large[kind].lineHeight) / Number(usual[kind].lineHeight)).toBeCloseTo(1.5);
    }
  });
});
