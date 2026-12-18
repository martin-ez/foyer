import { create } from "@bufbuild/protobuf";
import { SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { describe, expect, it } from "vitest";
import {
  byCardOrder,
  cardPlaces,
  placeName,
  samePlace,
  spacesWithCards,
} from "../src/cards/card-order";

const alex = "019a8f4e-5c00-7000-8000-000000000001";
const sam = "019a8f4e-5c00-7000-8000-000000000002";

function space(id: string, kind: SpaceKind, name: string, extra: { ownerId?: string } = {}) {
  return create(SpaceSchema, { id, kind, name, ...extra });
}

const inbox = space("019a8f4e-5c00-7000-8000-0000000000a0", SpaceKind.INBOX, "", { ownerId: alex });
const work = space("019a8f4e-5c00-7000-8000-0000000000a1", SpaceKind.PERSONAL, "Work", {
  ownerId: alex,
});
const home = space("019a8f4e-5c00-7000-8000-0000000000a2", SpaceKind.SHARED, "Home");
const garden = space("019a8f4e-5c00-7000-8000-0000000000a3", SpaceKind.PERSONAL, "Garden plans", {
  ownerId: alex,
});
const christmas = space("019a8f4e-5c00-7000-8000-0000000000a4", SpaceKind.SHARED, "Christmas");
const budget = space("019a8f4e-5c00-7000-8000-0000000000a5", SpaceKind.BUDGET, "Budget");

describe("cardPlaces", () => {
  it("lays the Calendar and the Inbox first, then the shared spaces, then the member's own", () => {
    const places = cardPlaces(alex, [garden, christmas, inbox, work, home]);

    expect(places).toEqual([
      { kind: "calendar" },
      { kind: "inbox" },
      { kind: "space", spaceId: home.id },
      { kind: "space", spaceId: christmas.id },
      { kind: "space", spaceId: work.id },
      { kind: "space", spaceId: garden.id },
    ]);
  });

  it("puts a space made last at the end of its kind", () => {
    const later = space("019a8f4e-5c00-7000-8000-0000000000b0", SpaceKind.SHARED, "Holidays");

    const places = cardPlaces(alex, [later, home, work]);

    expect(places.slice(2)).toEqual([
      { kind: "space", spaceId: home.id },
      { kind: "space", spaceId: later.id },
      { kind: "space", spaceId: work.id },
    ]);
  });

  it("lays the Budget after the Inbox and before the shared spaces, for every member", () => {
    for (const member of [alex, sam]) {
      const places = cardPlaces(member, [home, budget, inbox]);

      expect(places).toEqual([
        { kind: "calendar" },
        { kind: "inbox" },
        { kind: "budget" },
        { kind: "space", spaceId: home.id },
      ]);
    }
  });

  it("leaves out archived spaces and the personal spaces of others", () => {
    const archived = create(SpaceSchema, { ...home, archived: true });
    const samsOwn = space("019a8f4e-5c00-7000-8000-0000000000c0", SpaceKind.PERSONAL, "Sam's", {
      ownerId: sam,
    });

    const places = cardPlaces(alex, [archived, samsOwn, work]);

    expect(places.slice(2)).toEqual([{ kind: "space", spaceId: work.id }]);
  });
});

describe("spacesWithCards", () => {
  it("adds the Budget space to the listed spaces once it has arrived", () => {
    const ledger = {
      space: budget,
      items: new Map(),
      listLines: new Map(),
      debtStatements: new Map(),
      drafts: new Map(),
      draftChanges: new Map(),
      versions: new Map(),
    };

    expect(spacesWithCards({ spaces: [inbox, home], budget: ledger })).toEqual([
      inbox,
      home,
      budget,
    ]);
    expect(spacesWithCards({ spaces: [inbox, home], budget: null })).toEqual([inbox, home]);
  });
});

describe("byCardOrder", () => {
  it("sorts the Inbox first, the Budget, then the shared spaces, then personal ones, each as they were made", () => {
    const sorted = [garden, christmas, work, budget, home, inbox].sort(byCardOrder);

    expect(sorted.map(({ id }) => id)).toEqual([
      inbox.id,
      budget.id,
      home.id,
      christmas.id,
      work.id,
      garden.id,
    ]);
  });
});

describe("placeName", () => {
  it("names each card as the names under the row do", () => {
    const spaces = [home];

    expect(
      [
        { kind: "calendar" } as const,
        { kind: "inbox" } as const,
        { kind: "budget" } as const,
        { kind: "space", spaceId: home.id } as const,
      ].map((place) => placeName(place, spaces)),
    ).toEqual(["Calendar", "Inbox", "Budget", "Home"]);
  });
});

describe("samePlace", () => {
  it("tells places apart by their kind, and spaces by their id", () => {
    expect(samePlace({ kind: "calendar" }, { kind: "calendar" })).toBe(true);
    expect(samePlace({ kind: "calendar" }, { kind: "inbox" })).toBe(false);
    expect(samePlace({ kind: "space", spaceId: "a" }, { kind: "space", spaceId: "a" })).toBe(true);
    expect(samePlace({ kind: "space", spaceId: "a" }, { kind: "space", spaceId: "b" })).toBe(false);
    expect(samePlace({ kind: "inbox" }, { kind: "space", spaceId: "a" })).toBe(false);
  });

  it("tells the Budget apart from every space, its own included", () => {
    expect(samePlace({ kind: "budget" }, { kind: "budget" })).toBe(true);
    expect(samePlace({ kind: "budget" }, { kind: "inbox" })).toBe(false);
    expect(samePlace({ kind: "budget" }, { kind: "space", spaceId: budget.id })).toBe(false);
  });
});
