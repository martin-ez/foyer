import { describe, expect, it } from "vitest";
import { type OpenThing, OpenThings } from "../../src/documents/frame/open-things";

function withOpen(...kinds: OpenThing["kind"][]) {
  const things = new OpenThings();
  const closed: string[] = [];
  kinds.forEach((kind, index) => {
    const gone = things.add({
      kind,
      close: () => {
        closed.push(`${kind} ${index}`);
        gone();
      },
    });
  });
  return { things, closed };
}

describe("OpenThings", () => {
  it("closes a question first, then the toolbar's panel, then typing, then the rest", () => {
    const { things, closed } = withOpen("layer", "writing", "question", "panel");
    while (things.closeFirst()) {}
    expect(closed).toEqual(["question 2", "panel 3", "writing 1", "layer 0"]);
  });

  it("closes the last opened of two of a kind first", () => {
    const { things, closed } = withOpen("layer", "layer");
    things.closeFirst();
    expect(closed).toEqual(["layer 1"]);
  });

  it("says when nothing is open", () => {
    expect(new OpenThings().closeFirst()).toBe(false);
  });

  it("closes everything", () => {
    const { things, closed } = withOpen("layer", "question");
    things.closeAll();
    expect(closed).toHaveLength(2);
    expect(things.open.get()).toEqual([]);
  });
});
