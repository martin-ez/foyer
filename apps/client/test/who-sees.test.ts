import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { describe, expect, it } from "vitest";
import { describeChips, whoSees } from "../src/spaces/who-sees";

const alex = { id: "a", name: "Alex" };
const sam = { id: "b", name: "Sam" };

describe("whoSees", () => {
  it("is every member for a shared space and for the Budget space", () => {
    expect(whoSees({ kind: SpaceKind.SHARED, ownerId: "" }, [alex, sam])).toEqual([alex, sam]);
    expect(whoSees({ kind: SpaceKind.BUDGET, ownerId: "" }, [alex, sam])).toEqual([alex, sam]);
  });

  it("is every member for the household's Budget", () => {
    expect(whoSees({ kind: SpaceKind.BUDGET, ownerId: "" }, [alex, sam])).toEqual([alex, sam]);
  });

  it("is the owner alone for a personal space and for the Inbox", () => {
    expect(whoSees({ kind: SpaceKind.PERSONAL, ownerId: "b" }, [alex, sam])).toEqual([sam]);
    expect(whoSees({ kind: SpaceKind.INBOX, ownerId: "a" }, [alex, sam])).toEqual([alex]);
  });
});

describe("describeChips", () => {
  it("names whoever sees a space", () => {
    expect(describeChips(["Alex"])).toBe("Seen by Alex");
    expect(describeChips(["Alex", "Sam", "Kim"])).toBe("Seen by Alex, Sam and Kim");
  });
});
