import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { describe, expect, it } from "vitest";
import { describeChips, describeWhoSees, whoSees } from "../src/spaces/who-sees";

const alex = { id: "a", name: "Alex" };
const sam = { id: "b", name: "Sam" };

describe("whoSees", () => {
  it("is every member for a shared space", () => {
    expect(whoSees({ kind: SpaceKind.SHARED, ownerId: "" }, [alex, sam])).toEqual([alex, sam]);
  });

  it("is the owner alone for a personal space and for the Inbox", () => {
    expect(whoSees({ kind: SpaceKind.PERSONAL, ownerId: "b" }, [alex, sam])).toEqual([sam]);
    expect(whoSees({ kind: SpaceKind.INBOX, ownerId: "a" }, [alex, sam])).toEqual([alex]);
  });
});

describe("describeWhoSees", () => {
  it("says whether a space is shared or personal, and what the Inbox holds", () => {
    expect(describeWhoSees({ kind: SpaceKind.SHARED })).toBe("Shared");
    expect(describeWhoSees({ kind: SpaceKind.PERSONAL })).toBe("Personal");
    expect(describeWhoSees({ kind: SpaceKind.INBOX })).toBe("Only you · what has no space yet");
  });
});

describe("describeChips", () => {
  it("names whoever sees a space", () => {
    expect(describeChips(["Alex"])).toBe("Seen by Alex");
    expect(describeChips(["Alex", "Sam", "Kim"])).toBe("Seen by Alex, Sam and Kim");
  });
});
