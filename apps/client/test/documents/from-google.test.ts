import { change, newId } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { beforeEach, describe, expect, it } from "vitest";
import { descriptionOver } from "../../src/documents/household/from-google";
import { itemFacts } from "../../src/documents/household/item-facts";
import { HouseholdView } from "../../src/documents/household/view";
import { clock, PretendHousehold } from "./pretend-household";

let household: PretendHousehold;
let rehearsal: string;
beforeEach(() => {
  household = new PretendHousehold();
  rehearsal = household.item("Carol rehearsal");
});

function describedAs(googleDescription: string): HouseholdView {
  const { rows } = household.view;
  const item = rows.item.get(rehearsal);
  if (!item) throw new Error("There's no such item.");
  const described = new Map(rows.item).set(rehearsal, { ...item, googleDescription });
  return new HouseholdView({ ...rows, item: described });
}

let position = 0;
function write(...lines: string[]): void {
  for (const text of lines) {
    position += 1;
    const place = { parentId: rehearsal, position: `b${position}z` };
    household.make(
      change({
        case: "lineCreate",
        value: { lineId: newId(), kind: LineKind.TEXT, text, ...place },
      }),
    );
  }
}

describe("Google's own description of an item", () => {
  it("is shown over what's written on the page", () => {
    write("At the church hall.");
    const view = describedAs("Bring the blue folder.\nDoors open at 18:15.\n");
    expect(descriptionOver(view, rehearsal)).toBe("Bring the blue folder.\nDoors open at 18:15.");
  });

  it("isn't shown twice when the page starts with it, whatever its spaces and styles", () => {
    write("Bring the **blue** folder.", "Doors open at 18:15.", "And cake.");
    const view = describedAs("Bring the blue  folder.\n\nDoors open at 18:15.");
    expect(descriptionOver(view, rehearsal)).toBe("");
  });

  it("is shown once the page starts otherwise, or has only some of it", () => {
    write("Bring the blue folder.");
    const longer = "Bring the blue folder.\nDoors open at 18:15.";
    expect(descriptionOver(describedAs(longer), rehearsal)).toBe(longer);
    expect(descriptionOver(describedAs("Bring cake."), rehearsal)).toBe("Bring cake.");
  });

  it("is nothing for an item without one, or one that's gone", () => {
    expect(descriptionOver(describedAs(""), rehearsal)).toBe("");
    expect(descriptionOver(household.view, newId())).toBe("");
  });

  it("counts as something on the item's page", () => {
    const inside = (view: HouseholdView) => {
      const item = view.item(rehearsal);
      return item && itemFacts(view, item, { clock, since: 0 }).inside;
    };
    expect(inside(describedAs(""))).toBe("nothing");
    expect(inside(describedAs("Bring cake."))).toBe("something");
  });
});
