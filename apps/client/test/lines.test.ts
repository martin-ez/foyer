import { describe, expect, it } from "vitest";
import {
  addLineBelow,
  backspaceAtStart,
  canStep,
  changesHeld,
  deleteLine,
  emptyLine,
  type Line,
  type LineKind,
  type LineRules,
  landingDepths,
  landLines,
  liftedWith,
  liftOut,
  lineStart,
  moveLines,
  pickedLines,
  pickLines,
  pressReturn,
  stepIn,
  strikes,
  type Typing,
  toggleStyle,
  turnInto,
  typeText,
  writeText,
} from "../src/text/lines";

const allKinds: LineKind[] = [
  "paragraph",
  "heading1",
  "heading2",
  "heading3",
  "task",
  "bulleted",
  "numbered",
];

function rulesWith(overrides: Partial<LineRules> = {}): LineRules {
  let made = 0;
  return {
    kinds: allKinds,
    deepest: (kind) => (kind === "paragraph" || kind.startsWith("heading") ? 0 : 3),
    after: (kind) => (kind.startsWith("heading") ? "paragraph" : kind),
    fits: (line) => line.text.length <= 40,
    newId: () => {
      made += 1;
      return `new${made}`;
    },
    ...overrides,
  };
}

function sketch(...rows: string[]): Line[] {
  return rows.map((row, index) => {
    const spaces = /^ */.exec(row)?.[0].length ?? 0;
    const rest = row.slice(spaces);
    const started = lineStart(rest, allKinds);
    return {
      id: `l${index + 1}`,
      kind: started?.kind ?? "paragraph",
      depth: spaces / 2,
      text: started ? started.text : rest,
    };
  });
}

function drawn(lines: readonly Line[]): string[] {
  const starts: Record<LineKind, string> = {
    paragraph: "",
    heading1: "# ",
    heading2: "## ",
    heading3: "### ",
    task: "[ ] ",
    budget: "[budget] ",
    bulleted: "- ",
    numbered: "1. ",
    note: "[note] ",
    event: "[event] ",
  };
  return lines.map(({ kind, depth, text }) => "  ".repeat(depth) + starts[kind] + text);
}

function typingIn(lines: Line[], lineId: string, start: number, end = start): Typing {
  return { lines, caret: { lineId, selection: { start, end } }, picked: null };
}

describe("lineStart", () => {
  it("reads the kind Markdown's start of a line asks for, and what's typed after it", () => {
    expect(lineStart("# Shopping", allKinds)).toEqual({
      kind: "heading1",
      prefix: "# ",
      text: "Shopping",
    });
    expect(lineStart("## ", allKinds)).toEqual({ kind: "heading2", prefix: "## ", text: "" });
    expect(lineStart("### Notes", allKinds)?.kind).toBe("heading3");
    expect(lineStart("[ ] Call the plumber", allKinds)?.kind).toBe("task");
    expect(lineStart("- Oat milk", allKinds)?.kind).toBe("bulleted");
    expect(lineStart("* Oat milk", allKinds)?.kind).toBe("bulleted");
    expect(lineStart("1. Call", allKinds)?.text).toBe("Call");
  });

  it("reads nothing from other text, or from a start whose kind the place doesn't take", () => {
    expect(lineStart("#hashtag", allKinds)).toBe(null);
    expect(lineStart("2. Two", allKinds)).toBe(null);
    expect(lineStart("Buy milk", allKinds)).toBe(null);
    expect(lineStart("[ ] Call", ["paragraph", "bulleted"])).toBe(null);
  });
});

describe("typeText", () => {
  it("takes what's typed in the caret's line, with the caret after it", () => {
    const typing = typingIn(sketch("Buy mil"), "l1", 7);
    const typed = typeText(typing, rulesWith(), "Buy milk");
    expect(drawn(typed.lines)).toEqual(["Buy milk"]);
    expect(typed.caret).toEqual({ lineId: "l1", selection: { start: 8, end: 8 } });
  });

  it("turns a line into the kind of Markdown's start typed at its beginning", () => {
    const rules = rulesWith();
    const cases: [string, string][] = [
      ["# ", "# "],
      ["## ", "## "],
      ["### ", "### "],
      ["[ ] ", "[ ] "],
      ["- ", "- "],
      ["* ", "- "],
      ["1. ", "1. "],
    ];
    for (const [start, kind] of cases) {
      const typing = typingIn(sketch(`${start.slice(0, -1)}Spring`), "l1", start.length - 1);
      const typed = typeText(typing, rules, `${start}Spring`);
      expect(drawn(typed.lines)).toEqual([`${kind}Spring`]);
      expect(typed.caret.selection).toEqual({ start: 0, end: 0 });
    }
  });

  it("leaves a start typed as it is where the place doesn't take its kind", () => {
    const rules = rulesWith({ kinds: allKinds.filter((kind) => kind !== "task") });
    const typed = typeText(typingIn(sketch("[ ]"), "l1", 3), rules, "[ ] ");
    expect(typed.lines[0]).toMatchObject({ kind: "paragraph", text: "[ ] " });
  });

  it("doesn't turn a line again for an edit after a start it already has", () => {
    const lines: Line[] = [{ id: "l1", kind: "paragraph", depth: 0, text: "# tag" }];
    const typed = typeText(typingIn(lines, "l1", 5), rulesWith(), "# tags");
    expect(typed.lines[0]).toMatchObject({ kind: "paragraph", text: "# tags" });
  });

  it("acts as Return when Return types a line break, and as Tab when Tab types a tab", () => {
    const rules = rulesWith();
    const returned = typeText(typingIn(sketch("- Seeds"), "l1", 2), rules, "Se\neds");
    expect(drawn(returned.lines)).toEqual(["- Se", "- eds"]);
    const tabbed = typeText(typingIn(sketch("- Pots", "- Seeds"), "l2", 0), rules, "\tSeeds");
    expect(drawn(tabbed.lines)).toEqual(["- Pots", "  - Seeds"]);
  });

  it("makes lines of what's pasted, each of the kind Return would make, or the kind it starts", () => {
    const typing = typingIn(sketch("- Buy  please"), "l1", 4);
    const typed = typeText(typing, rulesWith(), "Buy oats\nmilk\n# Later\n please");
    expect(drawn(typed.lines)).toEqual(["- Buy oats", "- milk", "# Later", "-  please"]);
    expect(typed.caret.lineId).toBe(typed.lines[3]?.id);
    expect(typed.caret.selection).toEqual({ start: 0, end: 0 });
  });

  it("changes nothing when the text doesn't fit", () => {
    const typing = typingIn(sketch("Short"), "l1", 5);
    expect(typeText(typing, rulesWith(), "x".repeat(41))).toBe(typing);
  });
});

describe("writeText", () => {
  it("takes what's written in a line away from the caret, leaving the caret where it is", () => {
    const typing = typingIn(sketch("Buy milk", "[ ] Call the"), "l1", 3);
    const written = writeText(typing, rulesWith(), "l2", "Call the plumber");
    expect(drawn(written.lines)).toEqual(["Buy milk", "[ ] Call the plumber"]);
    expect(written.caret).toEqual(typing.caret);
  });

  it("puts the caret at the end of what's written in the caret's line", () => {
    const typing = typingIn(sketch("- Seeds"), "l1", 0);
    const written = writeText(typing, rulesWith(), "l1", "Seeds and pots");
    expect(drawn(written.lines)).toEqual(["- Seeds and pots"]);
    expect(written.caret).toEqual({ lineId: "l1", selection: { start: 14, end: 14 } });
  });

  it("keeps what's written as it is, never reading a start of Markdown in it", () => {
    const typing = typingIn(sketch("Notes"), "l1", 0);
    const written = writeText(typing, rulesWith(), "l1", "# 1");
    expect(written.lines[0]).toMatchObject({ kind: "paragraph", text: "# 1" });
  });

  it("changes nothing in a line that isn't typed, that's gone, or where the text doesn't fit", () => {
    const lines: Line[] = [
      { id: "l1", kind: "paragraph", depth: 0, text: "Short" },
      { id: "n1", kind: "note", depth: 0, text: "Plans" },
    ];
    const typing = typingIn(lines, "l1", 0);
    const rules = rulesWith({ kinds: [...allKinds, "note"] });
    expect(writeText(typing, rules, "n1", "Plans for May")).toBe(typing);
    expect(writeText(typing, rules, "gone", "Words")).toBe(typing);
    expect(writeText(typing, rules, "l1", "x".repeat(41))).toBe(typing);
  });
});

describe("pressReturn", () => {
  const rules = rulesWith();

  it("moves the text after the caret to a new line of the same kind and depth", () => {
    const typed = pressReturn(typingIn(sketch("  - Sow inside"), "l1", 3), rules);
    expect(drawn(typed.lines)).toEqual(["  - Sow", "  -  inside"]);
    expect(typed.caret).toEqual({ lineId: typed.lines[1]?.id, selection: { start: 0, end: 0 } });
  });

  it("drops the words selected", () => {
    const typed = pressReturn(typingIn(sketch("Sow seeds inside"), "l1", 3, 9), rules);
    expect(drawn(typed.lines)).toEqual(["Sow", " inside"]);
  });

  it("puts a new line above at a line's start, keeping the caret in its line", () => {
    const typed = pressReturn(typingIn(sketch("[ ] Order bulbs"), "l1", 0), rules);
    expect(drawn(typed.lines)).toEqual(["[ ] ", "[ ] Order bulbs"]);
    expect(typed.caret).toEqual({ lineId: "l1", selection: { start: 0, end: 0 } });
  });

  it("makes the kind the place says follows a heading", () => {
    const typed = pressReturn(typingIn(sketch("# Spring"), "l1", 6), rules);
    expect(drawn(typed.lines)).toEqual(["# Spring", ""]);
  });

  it("steps an empty line out, then turns it into text, so Return twice ends a list", () => {
    const once = pressReturn(typingIn(sketch("- Pots", "  - "), "l2", 0), rules);
    expect(drawn(once.lines)).toEqual(["- Pots", "- "]);
    const twice = pressReturn(once, rules);
    expect(drawn(twice.lines)).toEqual(["- Pots", ""]);
    const empty = pressReturn(typingIn(sketch("## "), "l1", 0), rules);
    expect(drawn(empty.lines)).toEqual([""]);
  });

  it("adds a new line after an empty one at the left edge", () => {
    const typed = pressReturn(typingIn(sketch("Title", ""), "l2", 0), rules);
    expect(drawn(typed.lines)).toEqual(["Title", "", ""]);
  });

  it("only lets go of the lines picked", () => {
    const typing: Typing = {
      ...typingIn(sketch("One"), "l1", 0),
      picked: { from: "l1", to: "l1" },
    };
    expect(pressReturn(typing, rules)).toEqual({ ...typing, picked: null });
  });
});

describe("stepIn", () => {
  const rules = rulesWith();

  it("steps a line in under the one above, with what's under it", () => {
    const lines = sketch("- Pots", "- Seeds", "  - Tomato", "- Soil");
    const typed = stepIn(typingIn(lines, "l2", 0), rules, 1);
    expect(drawn(typed.lines)).toEqual(["- Pots", "  - Seeds", "    - Tomato", "- Soil"]);
    expect(drawn(stepIn(typed, rules, -1).lines)).toEqual(drawn(lines));
  });

  it("never steps a line further in than under the one above", () => {
    const first = typingIn(sketch("- Pots"), "l1", 0);
    expect(stepIn(first, rules, 1)).toBe(first);
    const under = typingIn(sketch("- Pots", "  - Seeds"), "l2", 0);
    expect(stepIn(under, rules, 1)).toBe(under);
  });

  it("keeps a line within the steps the place allows its kind, and never left of the edge", () => {
    const deep = typingIn(sketch("- A", "  - B", "    - C", "      - D", "      - E"), "l5", 0);
    expect(stepIn(deep, rules, 1)).toBe(deep);
    const text = typingIn(sketch("Pots", "Seeds"), "l2", 0);
    expect(stepIn(text, rules, 1)).toBe(text);
    const edge = typingIn(sketch("- Pots"), "l1", 0);
    expect(stepIn(edge, rules, -1)).toBe(edge);
  });

  it("turns a heading a size smaller or bigger, and leaves the lines after it", () => {
    const lines = sketch("# Garden", "  - Pots");
    const smaller = stepIn(typingIn(lines, "l1", 0), rules, 1);
    expect(drawn(smaller.lines)).toEqual(["## Garden", "  - Pots"]);
    const smallest = stepIn(stepIn(smaller, rules, 1), rules, 1);
    expect(drawn(smallest.lines)).toEqual(["### Garden", "  - Pots"]);
    expect(stepIn(typingIn(lines, "l1", 0), rules, -1).lines).toEqual(lines);
  });

  it("steps every line picked together", () => {
    const lines = sketch("- A", "- B", "- C", "- D");
    const typing: Typing = { ...typingIn(lines, "l2", 0), picked: { from: "l3", to: "l2" } };
    expect(drawn(stepIn(typing, rules, 1).lines)).toEqual(["- A", "  - B", "  - C", "- D"]);
  });

  it("steps the line given rather than the caret's", () => {
    const typed = stepIn(typingIn(sketch("- A", "- B"), "l1", 0), rules, 1, "l2");
    expect(drawn(typed.lines)).toEqual(["- A", "  - B"]);
  });
});

describe("canStep", () => {
  it("says whether a line can step that way", () => {
    const typing = typingIn(sketch("- A", "- B"), "l1", 0);
    expect(canStep(typing, rulesWith(), 1, "l2")).toBe(true);
    expect(canStep(typing, rulesWith(), 1, "l1")).toBe(false);
    expect(canStep(typing, rulesWith(), -1, "l2")).toBe(false);
  });
});

describe("strikes", () => {
  it("strikes through tasks and budget items, and nothing else", () => {
    const line = (kind: LineKind): Line => ({ id: "l", kind, depth: 0, text: "Rent" });
    expect(strikes(line("task"))).toBe(true);
    expect(strikes(line("budget"))).toBe(true);
    expect(allKinds.filter((kind) => kind !== "task").some((kind) => strikes(line(kind)))).toBe(
      false,
    );
  });
});

describe("backspaceAtStart", () => {
  const rules = rulesWith();

  it("turns a line into text, then joins it to the line above", () => {
    const lines = sketch("Pots", "  - Seeds");
    const turned = backspaceAtStart(typingIn(lines, "l2", 0), rules);
    expect(drawn(turned.lines)).toEqual(["Pots", "Seeds"]);
    const joined = backspaceAtStart(turned, rules);
    expect(drawn(joined.lines)).toEqual(["PotsSeeds"]);
    expect(joined.caret).toEqual({ lineId: "l1", selection: { start: 4, end: 4 } });
  });

  it("does nothing on the first line's text", () => {
    const typing = typingIn(sketch("Pots"), "l1", 0);
    expect(backspaceAtStart(typing, rules)).toBe(typing);
  });

  it("deletes the lines picked, leaving one at least", () => {
    const lines = sketch("A", "B", "C");
    const some: Typing = { ...typingIn(lines, "l2", 0), picked: { from: "l2", to: "l3" } };
    const deleted = backspaceAtStart(some, rules);
    expect(drawn(deleted.lines)).toEqual(["A"]);
    expect(deleted.caret).toEqual({ lineId: "l1", selection: { start: 1, end: 1 } });
    const all: Typing = {
      ...typingIn(sketch("# A", "B"), "l1", 0),
      picked: { from: "l1", to: "l2" },
    };
    expect(drawn(backspaceAtStart(all, rules).lines)).toEqual([""]);
  });
});

describe("moveLines", () => {
  it("moves a line with what's under it past the line above or below", () => {
    const lines = sketch("- A", "- B", "  - b", "- C");
    const up = moveLines(typingIn(lines, "l2", 0), -1);
    expect(drawn(up.lines)).toEqual(["- B", "  - b", "- A", "- C"]);
    const down = moveLines(typingIn(lines, "l2", 0), 1);
    expect(drawn(down.lines)).toEqual(["- A", "- C", "- B", "  - b"]);
  });

  it("moves past what's under the line above", () => {
    const lines = sketch("- A", "  - a", "- B");
    expect(drawn(moveLines(typingIn(lines, "l3", 0), -1).lines)).toEqual(["- B", "- A", "  - a"]);
  });

  it("steps a line out as far as it must where it lands", () => {
    const lines = sketch("- A", "  - a");
    expect(drawn(moveLines(typingIn(lines, "l2", 0), -1).lines)).toEqual(["- a", "- A"]);
  });

  it("does nothing past the first or last line", () => {
    const typing = typingIn(sketch("A", "B"), "l1", 0);
    expect(moveLines(typing, -1)).toBe(typing);
    const last = typingIn(sketch("A", "B"), "l2", 0);
    expect(moveLines(last, 1)).toBe(last);
  });

  it("moves the lines picked together", () => {
    const lines = sketch("A", "B", "C", "D");
    const typing: Typing = { ...typingIn(lines, "l2", 0), picked: { from: "l2", to: "l3" } };
    expect(drawn(moveLines(typing, 1).lines)).toEqual(["A", "D", "B", "C"]);
  });
});

describe("liftedWith", () => {
  it("lifts a line with the lines under it", () => {
    const lines = sketch("- A", "  - a", "    - i", "- B");
    expect(liftedWith(lines, "l1")).toEqual({ first: 0, end: 3 });
    expect(liftedWith(lines, "l2")).toEqual({ first: 1, end: 3 });
    expect(liftedWith(lines, "l4")).toEqual({ first: 3, end: 4 });
  });

  it("lifts nothing for a line that isn't there", () => {
    expect(liftedWith(sketch("A"), "l9")).toBeNull();
  });
});

describe("landingDepths", () => {
  const rules = rulesWith();

  it("goes from the depth of the line below to one step in under the line above", () => {
    const lines = sketch("- A", "  - a", "- B", "- C");
    expect(landingDepths(lines, rules, "l4", 2)).toEqual({ least: 0, most: 2 });
    expect(landingDepths(lines, rules, "l4", 0)).toEqual({ least: 0, most: 0 });
  });

  it("lands only under a line that the line below is already under", () => {
    const lines = sketch("- A", "  - a", "- B");
    expect(landingDepths(lines, rules, "l3", 1)).toEqual({ least: 1, most: 1 });
  });

  it("keeps every line it lifts within the steps the place allows its kind", () => {
    const lines = sketch("- A", "  - a", "- B", "  - b");
    const twoDeep = rulesWith({ deepest: (kind) => (kind === "bulleted" ? 2 : 0) });
    expect(landingDepths(lines, twoDeep, "l3", 2)).toEqual({ least: 0, most: 1 });
  });

  it("can't land a heading between a line and the line under it", () => {
    const lines = sketch("- A", "  - a", "# Plans");
    expect(landingDepths(lines, rules, "l3", 1)).toBeNull();
    expect(landingDepths(lines, rules, "l3", 0)).toEqual({ least: 0, most: 0 });
  });

  it("steps in only under a line the place lets it step in under", () => {
    const underItems = rulesWith({ nests: (_line, above) => above.kind !== "paragraph" });
    const lines = sketch("A", "- B", "- C");
    expect(landingDepths(lines, underItems, "l3", 1)).toEqual({ least: 0, most: 0 });
    expect(landingDepths(lines, underItems, "l3", 2)).toEqual({ least: 0, most: 1 });
    const under: Line[] = [
      ...sketch("A", "  - a"),
      { id: "l3", kind: "bulleted", depth: 0, text: "C" },
    ];
    expect(landingDepths(under, underItems, "l3", 1)).toBeNull();
  });

  it("gives nothing past the ends of the other lines", () => {
    const lines = sketch("A", "B");
    expect(landingDepths(lines, rules, "l1", 2)).toBeNull();
    expect(landingDepths(lines, rules, "l1", -1)).toBeNull();
  });
});

describe("landLines", () => {
  const rules = rulesWith();

  it("moves a line with what's under it into the gap, its lines keeping their steps", () => {
    const lines = sketch("- A", "- B", "  - b", "- C");
    const landed = landLines(lines, rules, "l2", 2, 1);
    expect(landed && drawn(landed)).toEqual(["- A", "- C", "  - B", "    - b"]);
  });

  it("puts a line back where it was", () => {
    const lines = sketch("- A", "- B", "- C");
    const landed = landLines(lines, rules, "l2", 1, 0);
    expect(landed && drawn(landed)).toEqual(drawn(lines));
  });

  it("lands nowhere it can't", () => {
    const lines = sketch("- A", "  - a", "- B");
    expect(landLines(lines, rules, "l3", 1, 0)).toBeNull();
    expect(landLines(sketch("A", "B"), rulesWith({ fits: () => false }), "l1", 1, 0)).toBeNull();
  });
});

describe("liftOut", () => {
  it("takes a line out with what's under it, stepped out to the left edge", () => {
    const lifted = liftOut(sketch("- A", "  - a", "    - i", "- B"), "l2");
    expect(lifted && drawn(lifted.lifted)).toEqual(["- a", "  - i"]);
    expect(lifted && drawn(lifted.left)).toEqual(["- A", "- B"]);
  });

  it("takes nothing out for a line that isn't there", () => {
    expect(liftOut(sketch("A"), "l9")).toBeNull();
  });
});

describe("pickLines", () => {
  it("picks the caret's line, then one more line each time", () => {
    const typing = typingIn(sketch("A", "B", "C"), "l2", 0);
    const one = pickLines(typing, 1);
    expect(pickedLines(one).map(({ text }) => text)).toEqual(["B"]);
    const two = pickLines(one, 1);
    expect(pickedLines(two).map(({ text }) => text)).toEqual(["B", "C"]);
    expect(pickedLines(pickLines(two, 1)).map(({ text }) => text)).toEqual(["B", "C"]);
    const back = pickLines(pickLines(two, -1), -1);
    expect(pickedLines(back).map(({ text }) => text)).toEqual(["A", "B"]);
  });
});

describe("toggleStyle", () => {
  const rules = rulesWith();

  it("puts bold or italic around the words selected, and takes it off again", () => {
    const typing = typingIn(sketch("Buy oat milk"), "l1", 4, 7);
    const bold = toggleStyle(typing, rules, "bold");
    expect(bold.lines[0]?.text).toBe("Buy **oat** milk");
    expect(bold.caret.selection).toEqual({ start: 6, end: 9 });
    const both = toggleStyle(bold, rules, "italic");
    expect(both.lines[0]?.text).toBe("Buy ***oat*** milk");
    const italic = toggleStyle(both, rules, "bold");
    expect(italic.lines[0]?.text).toBe("Buy *oat* milk");
    expect(toggleStyle(italic, rules, "italic").lines[0]?.text).toBe("Buy oat milk");
  });

  it("leaves a task's title plain", () => {
    const typing = typingIn(sketch("[ ] Buy milk"), "l1", 0, 3);
    expect(toggleStyle(typing, rules, "bold")).toBe(typing);
  });

  it("leaves a budget item's name plain", () => {
    const item: Line = { id: "rent", kind: "budget", depth: 0, text: "Rent" };
    const typing = typingIn([item], "rent", 0, 4);
    expect(toggleStyle(typing, rules, "bold")).toBe(typing);
  });
});

describe("turnInto", () => {
  it("turns the caret's line into another kind, stepping out as far as the kind must", () => {
    const typed = turnInto(typingIn(sketch("- A", "  - B"), "l2", 0), rulesWith(), "heading2");
    expect(drawn(typed.lines)).toEqual(["- A", "## B"]);
  });

  it("turns only into a kind the place takes", () => {
    const rules = rulesWith({ kinds: ["paragraph"] });
    const typing = typingIn(sketch("A"), "l1", 0);
    expect(turnInto(typing, rules, "task")).toBe(typing);
  });

  it("turns the line it's given, wherever the caret is", () => {
    const typed = turnInto(typingIn(sketch("A", "B"), "l1", 0), rulesWith(), "heading1", "l2");
    expect(drawn(typed.lines)).toEqual(["A", "# B"]);
  });
});

describe("a line the place keeps the kind of", () => {
  const keeping = () => rulesWith({ keeps: (line) => (line.id === "l1" ? "It has a date" : null) });

  it("stays a task when Return is pressed in it empty, with a new line after it", () => {
    const typed = pressReturn(typingIn(sketch("[ ] "), "l1", 0), keeping());
    expect(drawn(typed.lines)).toEqual(["[ ] ", "[ ] "]);
    expect(typed.caret).toEqual({ lineId: "new1", selection: { start: 0, end: 0 } });
  });

  it("stays a task when Backspace is pressed at its start", () => {
    const typing = typingIn(sketch("[ ] Seeds"), "l1", 0);
    expect(backspaceAtStart(typing, keeping())).toBe(typing);
  });

  it("stays a task when Markdown's start is typed at its beginning", () => {
    const typed = typeText(typingIn(sketch("[ ] #Seeds"), "l1", 1), keeping(), "# Seeds");
    expect(drawn(typed.lines)).toEqual(["[ ] # Seeds"]);
  });

  it("is replaced by a new empty line of text when every line is deleted", () => {
    const typed = deleteLine(typingIn(sketch("[ ] Seeds"), "l1", 0), keeping(), "l1");
    expect(typed.lines).toEqual([{ id: "new1", kind: "paragraph", depth: 0, text: "" }]);
    expect(typed.caret).toEqual({ lineId: "new1", selection: { start: 0, end: 0 } });
  });
});

describe("a note or an event among the lines", () => {
  const rules = rulesWith();
  const lines: Line[] = [
    { id: "l1", kind: "note", depth: 0, text: "Garden plans" },
    { id: "l2", kind: "paragraph", depth: 0, text: "Seeds" },
  ];

  it("never turns into a typed kind", () => {
    const typing = typingIn(lines, "l1", 0);
    expect(turnInto(typing, rules, "heading1")).toBe(typing);
  });

  it("never takes the line below joined into it by Backspace", () => {
    const typing = typingIn(lines, "l2", 0);
    expect(backspaceAtStart(typing, rules)).toBe(typing);
  });
});

describe("addLineBelow", () => {
  it("adds an empty line right under the line, of the kind Return makes, with the caret in it", () => {
    const typed = addLineBelow(typingIn(sketch("- A", "  - B", "C"), "l3", 0), rulesWith(), "l1");
    expect(drawn(typed.lines)).toEqual(["- A", "- ", "  - B", "C"]);
    expect(typed.caret).toEqual({ lineId: "new1", selection: { start: 0, end: 0 } });
    expect(typed.picked).toBe(null);
  });

  it("makes the line after a heading text, and a kind asked for, at the depth it can take", () => {
    const rules = rulesWith();
    const heading = addLineBelow(typingIn(sketch("# A"), "l1", 0), rules, "l1");
    expect(drawn(heading.lines)).toEqual(["# A", ""]);
    const typing = typingIn(sketch("- A", "  - B"), "l2", 0);
    expect(drawn(addLineBelow(typing, rules, "l2", "heading2").lines)).toEqual([
      "- A",
      "  - B",
      "## ",
    ]);
  });

  it("leaves the lines as they are for a line that isn't there", () => {
    const typing = typingIn(sketch("A"), "l1", 0);
    expect(addLineBelow(typing, rulesWith(), "gone")).toBe(typing);
  });
});

describe("deleteLine", () => {
  it("deletes the line with what's under it, the caret at the end of the line above", () => {
    const typing = typingIn(sketch("Top", "- A", "  - B", "- C"), "l4", 1);
    const typed = deleteLine(typing, rulesWith(), "l2");
    expect(drawn(typed.lines)).toEqual(["Top", "- C"]);
    expect(typed.caret).toEqual({ lineId: "l1", selection: { start: 3, end: 3 } });
  });

  it("puts the caret at the start of the line below when it deletes the first", () => {
    const typed = deleteLine(typingIn(sketch("A", "B"), "l1", 1), rulesWith(), "l1");
    expect(drawn(typed.lines)).toEqual(["B"]);
    expect(typed.caret).toEqual({ lineId: "l2", selection: { start: 0, end: 0 } });
  });

  it("leaves one empty line of text when it deletes them all", () => {
    const typed = deleteLine(typingIn(sketch("# A"), "l1", 1), rulesWith(), "l1");
    expect(drawn(typed.lines)).toEqual([""]);
    expect(typed.caret).toEqual({ lineId: "l1", selection: { start: 0, end: 0 } });
  });
});

describe("emptyLine", () => {
  it("empties the line, with the caret at its start, keeping its kind", () => {
    const typed = emptyLine(typingIn(sketch("A", "- /he"), "l2", 4), "l2");
    expect(drawn(typed.lines)).toEqual(["A", "- "]);
    expect(typed.caret).toEqual({ lineId: "l2", selection: { start: 0, end: 0 } });
  });
});

describe("changesHeld", () => {
  const rules = rulesWith();
  const held = new Set(["l2"]);

  it("finds a change to the text, kind or depth of a line someone else holds", () => {
    const lines = sketch("Shopping", "- Milk", "Eggs");
    const joined = backspaceAtStart(typingIn(lines, "l3", 0), rules);
    const stepped = stepIn(typingIn(lines, "l2", 0), rules, 1);
    const turned = turnInto(typingIn(lines, "l2", 0), rules, "task");

    for (const next of [joined, stepped, turned]) {
      expect(changesHeld(typingIn(lines, "l3", 0), next, held)).toBe(true);
    }
  });

  it("finds a line someone else holds taken away", () => {
    const lines = sketch("Shopping", "Milk");
    const next = typingIn(sketch("Shopping"), "l1", 0);

    expect(changesHeld(typingIn(lines, "l1", 0), next, held)).toBe(true);
  });

  it("lets the other lines change, and the held line move among them", () => {
    const lines = sketch("Shopping", "Milk", "Eggs");
    const typed = typeText(typingIn(lines, "l3", 4), rules, "Eggs and ham");
    const returned = pressReturn(typingIn(lines, "l1", 8), rules);
    const moved = moveLines(typingIn(lines, "l3", 0), -1);

    for (const next of [typed, returned, moved]) {
      expect(changesHeld(typingIn(lines, "l3", 0), next, held)).toBe(false);
    }
  });

  it("finds nothing when nobody else holds a line", () => {
    const lines = sketch("Shopping", "Milk");
    const next = typingIn(sketch("Shopping"), "l1", 0);

    expect(changesHeld(typingIn(lines, "l1", 0), next, new Set())).toBe(false);
    expect(changesHeld(typingIn(lines, "l1", 0), next)).toBe(false);
  });
});
