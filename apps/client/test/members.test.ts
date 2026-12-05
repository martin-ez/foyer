import { describe, expect, it } from "vitest";
import { memberColours } from "../src/design/tokens";
import { initialOf, memberColour } from "../src/people/members";

const idJoined = (order: number) => `019a8f4e-5c00-7000-8000-${String(order).padStart(12, "0")}`;

describe("memberColour", () => {
  const seven = Array.from({ length: 7 }, (_, order) => ({ id: idJoined(order + 1) }));

  it("gives members the colours in the order they joined, the first member the first colour", () => {
    expect(seven.slice(0, 6).map(({ id }) => memberColour(id, seven))).toEqual([
      "#D6702C",
      "#4A90C8",
      "#5A9A44",
      "#A97BC0",
      "#AD8410",
      "#D6677A",
    ]);
  });

  it("starts again from the first colour for a seventh member", () => {
    const [, , , , , , seventh] = seven;
    expect(memberColour(seventh?.id ?? "", seven)).toBe(memberColours[0]);
  });

  it("is the same whatever order the household lists members in", () => {
    const reversed = [...seven].reverse();
    for (const { id } of seven) expect(memberColour(id, reversed)).toBe(memberColour(id, seven));
  });

  it("never changes a member's colour when someone joins after them", () => {
    const before = seven.slice(0, 3);
    for (const { id } of before) expect(memberColour(id, seven)).toBe(memberColour(id, before));
  });

  it("gives a member missing from the list the colour of the place their id would have", () => {
    const [first, second, third] = seven;
    const withoutSecond = [first, third].flatMap((member) => (member ? [member] : []));
    expect(memberColour(second?.id ?? "", withoutSecond)).toBe(memberColours[1]);
  });
});

describe("initialOf", () => {
  it("is the name's first letter in capitals", () => {
    expect(initialOf("sam")).toBe("S");
    expect(initialOf("  Ali ")).toBe("A");
  });

  it("keeps an accent typed as a separate mark", () => {
    expect(initialOf("élodie")).toBe("É");
  });

  it("keeps a letter written with two code units whole", () => {
    expect(initialOf("𝒜lex")).toBe("𝒜");
  });

  it("is a question mark for a blank name", () => {
    expect(initialOf("")).toBe("?");
    expect(initialOf("   ")).toBe("?");
  });
});
