import { describe, expect, it } from "vitest";
import type { RowParts } from "../src/frame/parts";
import { RowsInSight } from "../src/frame/rows-in-sight";

const row = () => ({}) as RowParts;

describe("RowsInSight", () => {
  it("are on the page only while they're in sight", () => {
    const page = new Map<string, RowParts>();
    const rows = new RowsInSight();
    const [dentist, tuner] = [row(), row()];
    rows.set("dentist", dentist);
    expect(page.size).toBe(0);

    const leave = rows.showOn(page);
    rows.set("tuner", tuner);
    expect([...page]).toEqual([
      ["dentist", dentist],
      ["tuner", tuner],
    ]);
    rows.delete("tuner");
    expect([...page.keys()]).toEqual(["dentist"]);

    leave();
    expect(page.size).toBe(0);
    rows.set("tuner", tuner);
    expect(page.size).toBe(0);
    expect(rows.size).toBe(2);
  });

  it("leave a row of the same thing in another part of the page alone", () => {
    const page = new Map<string, RowParts>();
    const [first, second] = [new RowsInSight(), new RowsInSight()];
    const [here, there] = [row(), row()];
    first.set("trip", here);
    second.set("trip", there);
    const leave = first.showOn(page);
    second.showOn(page);
    leave();
    expect(page.get("trip")).toBe(there);
  });
});
