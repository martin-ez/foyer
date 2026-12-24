import { describe, expect, it } from "vitest";
import { joinsOf } from "../../src/documents/frame/joins";
import type { Step } from "../../src/documents/frame/trail";

const garden: Step = { id: "garden", way: "row" };
const holidays: Step = { id: "holidays", way: "row" };

describe("the rows joined to the column beside", () => {
  it("are the one that's open, unless a link opened it", () => {
    expect(joinsOf(null, null)).toEqual([]);
    expect(joinsOf(garden, null)).toEqual([{ step: garden, leftWidth: null }]);
    expect(joinsOf({ ...garden, way: "link" }, null)).toEqual([]);
  });

  it("are also the one that's on its way off, as wide as it was and under the other", () => {
    const left = { step: garden, width: 420 };
    expect(joinsOf(null, left)).toEqual([{ step: garden, leftWidth: 420 }]);
    expect(joinsOf(holidays, left)).toEqual([
      { step: garden, leftWidth: 420 },
      { step: holidays, leftWidth: null },
    ]);
  });

  it("are only the one that's open when it's opened again on its way off", () => {
    expect(joinsOf(garden, { step: garden, width: 420 })).toEqual([
      { step: garden, leftWidth: null },
    ]);
  });
});
