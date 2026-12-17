import { create } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { type Item, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { CompletionSchema } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import { describe, expect, it } from "vitest";
import {
  daysTicked,
  doneBefore,
  foldLines,
  leftToDo,
  sectionEnd,
  unfoldedBy,
  unfoldLines,
} from "../src/tasks/heading-folds";
import type { Line, LineKind } from "../src/text/lines";

function line(id: string, kind: LineKind = "task", depth = 0): Line {
  return { id, kind, depth, text: id };
}

function ids(lines: readonly Line[]): string[] {
  return lines.map(({ id }) => id);
}

const list = [
  line("intro", "paragraph"),
  line("jobs", "heading1"),
  line("fence"),
  line("skip"),
  line("tools", "heading3"),
  line("shears"),
  line("blades", "task", 1),
  line("mower"),
  line("spring", "heading1"),
  line("beds"),
  line("ideas", "heading2"),
  line("pond", "paragraph"),
];

describe("a heading's section", () => {
  it("runs to the next heading of its size or bigger", () => {
    expect(sectionEnd(list, 1)).toBe(8);
    expect(sectionEnd(list, 4)).toBe(8);
    expect(sectionEnd(list, 10)).toBe(12);
  });

  it("is nothing for a line that isn't a heading", () => {
    expect(sectionEnd(list, 2)).toBe(3);
  });
});

describe("what's left to do under a heading", () => {
  it("counts the tasks not ticked, those under headings inside it and under tasks included", () => {
    const done = new Set(["fence", "blades"]);
    const left = leftToDo(list, (id) => done.has(id));

    expect(left.get("jobs")).toEqual({ open: 3, all: 5 });
    expect(left.get("tools")).toEqual({ open: 2, all: 3 });
    expect(left.get("spring")).toEqual({ open: 1, all: 1 });
  });

  it("says nothing for a heading that owns no task", () => {
    expect(leftToDo(list, () => false).has("ideas")).toBe(false);
  });
});

describe("folding headings", () => {
  it("tucks a folded heading's section away under it", () => {
    const folded = foldLines(list, new Set(["jobs"]));

    expect(ids(folded.shown)).toEqual(["intro", "jobs", "spring", "beds", "ideas", "pond"]);
    expect(ids(folded.tucked.get("jobs") ?? [])).toEqual(ids(list.slice(2, 8)));
  });

  it("tucks a folded heading inside a folded section away with that section", () => {
    const folded = foldLines(list, new Set(["jobs", "tools"]));

    expect(ids(folded.shown)).toEqual(["intro", "jobs", "spring", "beds", "ideas", "pond"]);
    expect([...folded.tucked.keys()]).toEqual(["jobs"]);
  });

  it("shows a folded heading with nothing under it as it is", () => {
    const lines = [line("empty", "heading1"), line("next", "heading1"), line("a")];

    expect(ids(foldLines(lines, new Set(["empty"])).shown)).toEqual(["empty", "next", "a"]);
  });

  it("tucks away nothing for a folded line that isn't a heading", () => {
    expect(ids(foldLines(list, new Set(["shears"])).shown)).toEqual(ids(list));
  });
});

describe("writing a list with folded headings", () => {
  const folded = foldLines(list, new Set(["tools", "ideas"]));

  it("puts each section back under its heading", () => {
    expect(ids(unfoldLines(folded.shown, folded))).toEqual(ids(list));
  });

  it("follows a heading moved elsewhere with its section", () => {
    const shown = ["intro", "jobs", "fence", "skip", "spring", "beds", "ideas", "tools"];
    const moved = shown.map((id) => folded.shown.find((each) => each.id === id) as Line);

    expect(ids(unfoldLines(moved, folded))).toEqual([
      "intro",
      "jobs",
      "fence",
      "skip",
      "spring",
      "beds",
      "ideas",
      "pond",
      "tools",
      "shears",
      "blades",
      "mower",
    ]);
  });

  it("puts lines just added after a heading first in its section", () => {
    const shown = [...folded.shown];
    shown.splice(shown.findIndex(({ id }) => id === "tools") + 1, 0, line("oil"), line("rake"));

    expect(ids(unfoldLines(shown, folded)).slice(4, 10)).toEqual([
      "tools",
      "oil",
      "rake",
      "shears",
      "blades",
      "mower",
    ]);
  });

  it("keeps a section where it was when its heading has gone, after the line before it", () => {
    const shown = folded.shown.filter(({ id }) => id !== "tools");

    expect(ids(unfoldLines(shown, folded))).toEqual(ids(list.filter(({ id }) => id !== "tools")));
  });

  it("keeps a section first when its heading and every line before it have gone", () => {
    const lines = [line("top", "heading1"), line("a"), line("b", "heading1")];
    const top = foldLines(lines, new Set(["top"]));

    expect(ids(unfoldLines([line("b", "heading1")], top))).toEqual(["a", "b"]);
  });

  it("never puts a line back twice, such as one Undo brought back into sight", () => {
    const shown = [...folded.shown];
    shown.splice(shown.findIndex(({ id }) => id === "tools") + 1, 0, line("shears"));

    expect(ids(unfoldLines(shown, folded)).filter((id) => id === "shears")).toHaveLength(1);
  });
});

describe("unfolding what a write puts in a folded section", () => {
  const foldedIds = new Set(["tools", "ideas"]);
  const folded = foldLines(list, foldedIds);

  it("unfolds a heading a new line went under", () => {
    const shown = [...folded.shown];
    shown.splice(shown.findIndex(({ id }) => id === "tools") + 1, 0, line("oil"));

    expect(unfoldedBy(unfoldLines(shown, folded), foldedIds, folded)).toEqual(["tools"]);
  });

  it("unfolds a heading whose section grew over lines shown, as it turned bigger", () => {
    const lines = [line("b", "heading3"), line("y"), line("c", "heading2"), line("z")];
    const small = foldLines(lines, new Set(["b"]));
    const shown = small.shown.map((each) =>
      each.id === "b" ? { ...each, kind: "heading1" as const } : each,
    );

    expect(unfoldedBy(unfoldLines(shown, small), new Set(["b"]), small)).toEqual(["b"]);
  });

  it("leaves a heading folded when only its own section is under it", () => {
    expect(unfoldedBy(unfoldLines(folded.shown, folded), foldedIds, folded)).toEqual([]);
  });
});

describe("headings whose tasks are all done", () => {
  const today = "2026-12-17";

  it("are done before today when their last task was ticked on an earlier day", () => {
    const ticked = new Map([
      ["beds", "2026-12-15"],
      ["fence", "2026-12-14"],
      ["skip", "2026-12-16"],
      ["shears", "2026-12-10"],
      ["blades", "2026-12-10"],
      ["mower", "2026-12-11"],
    ]);
    const done = doneBefore(list, (id) => ticked.get(id) ?? null, today);

    expect(done).toEqual(
      new Map([
        ["jobs", "2026-12-16"],
        ["tools", "2026-12-11"],
        ["spring", "2026-12-15"],
      ]),
    );
  });

  it("aren't while a task is open, or once the last was ticked today", () => {
    const ticked = new Map([
      ["beds", today],
      ["fence", "2026-12-14"],
    ]);
    const done = doneBefore(list, (id) => ticked.get(id) ?? null, today);

    expect(done.has("jobs")).toBe(false);
    expect(done.has("spring")).toBe(false);
  });

  it("never count a heading with no task", () => {
    expect(doneBefore(list, () => "2026-12-01", today).has("ideas")).toBe(false);
  });
});

describe("the days tasks were ticked on", () => {
  const items = new Map<string, Item>(
    [
      create(ItemSchema, { id: "fence", kind: ItemKind.TASK }),
      create(ItemSchema, { id: "bins", kind: ItemKind.TASK, repeat: "weekly", date: "2026-12-21" }),
      create(ItemSchema, { id: "pond", kind: ItemKind.NOTE }),
    ].map((item) => [item.id, item]),
  );

  function tick(itemId: string, on: Date, occurrence = "") {
    return create(CompletionSchema, { itemId, occurrence, doneAt: timestampFromDate(on) });
  }

  it("gives each ticked task the day it was ticked on, by the device's clock", () => {
    const evening = new Date(2026, 11, 14, 23, 30);
    expect(daysTicked(items, [tick("fence", evening)])).toEqual(new Map([["fence", "2026-12-14"]]));
  });

  it("counts a repeating task ticked only for its current occurrence", () => {
    const ticks = [
      tick("bins", new Date(2026, 11, 14, 8), "2026-12-14"),
      tick("bins", new Date(2026, 11, 21, 8), "2026-12-21"),
    ];
    expect(daysTicked(items, ticks)).toEqual(new Map([["bins", "2026-12-21"]]));
    expect(daysTicked(items, ticks.slice(0, 1))).toEqual(new Map());
  });

  it("leaves out what isn't a task, and tasks no longer there", () => {
    const noon = new Date(2026, 11, 14, 12);
    expect(daysTicked(items, [tick("pond", noon), tick("gone", noon)])).toEqual(new Map());
  });
});
