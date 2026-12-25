import { change, newId } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";
import { pageRows } from "../src/writing/page-rows";
import { Paper } from "../src/writing/paper";
import { PretendHousehold } from "./pretend-household";

const pageOf = (household: PretendHousehold) => new Paper(household.home, household.home);

function write(household: PretendHousehold, position: string, kind: LineKind) {
  const value = { lineId: newId(), parentId: household.home, position, kind, text: "A" };
  household.make(change({ case: "lineCreate", value }));
}

describe("the rows of a page", () => {
  it("count the numbers that follow each other, and start over after another row", () => {
    const household = new PretendHousehold();
    const { NUMBER, TEXT } = LineKind;
    for (const [at, kind] of [NUMBER, NUMBER, TEXT, NUMBER].entries()) {
      write(household, `a${at + 1}`, kind);
    }
    const rows = pageRows(pageOf(household), household.view);
    expect(rows.map(({ number }) => number)).toEqual([1, 2, null, 1]);
  });

  it("say which items the page leaves out all the items of", () => {
    const household = new PretendHousehold();
    const shed = household.item("The shed");
    const beds = household.item("The beds");
    household.tick(household.item("Nails", { parentId: shed }));
    household.item("Dig", { parentId: beds });
    const setsShowDone = (showDone: boolean) =>
      household.make(
        change({ case: "spaceSetShowDone", value: { spaceId: household.home, showDone } }),
      );
    const cleared = () =>
      pageRows(pageOf(household), household.view)
        .filter(({ isCleared }) => isCleared)
        .map(({ id }) => id);

    setsShowDone(false);
    expect(cleared()).toEqual([shed]);
    setsShowDone(true);
    expect(cleared()).toEqual([]);
  });
});
