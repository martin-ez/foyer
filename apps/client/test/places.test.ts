import { create } from "@bufbuild/protobuf";
import { SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { describe, expect, it } from "vitest";
import { placeAt, placeHref, placeOfSpace } from "../src/shell/places";

const inbox = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a0",
  kind: SpaceKind.INBOX,
});
const budget = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000b0",
  kind: SpaceKind.BUDGET,
  name: "Budget",
});
const home = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a1",
  kind: SpaceKind.SHARED,
  name: "Home",
});

describe("placeHref and placeAt", () => {
  it("give each card's view its own address, and read it back", () => {
    const places = [
      { kind: "calendar" },
      { kind: "inbox" },
      { kind: "budget" },
      { kind: "space", spaceId: home.id },
    ] as const;

    expect(places.map(placeHref)).toEqual(["/calendar", "/inbox", "/budget", `/spaces/${home.id}`]);
    for (const place of places) expect(placeAt(placeHref(place))).toEqual(place);
  });

  it("keeps a space's id whole, whatever it holds", () => {
    const place = { kind: "space", spaceId: "a/b c" } as const;

    expect(placeHref(place)).toBe("/spaces/a%2Fb%20c");
    expect(placeAt(placeHref(place))).toEqual(place);
  });

  it("finds no place at an address that shows none", () => {
    for (const pathname of [
      "/",
      "/today",
      "/tasks",
      "/overview",
      "/spaces",
      "/calendar/more",
      "/budget/more",
    ]) {
      expect(placeAt(pathname)).toBeNull();
    }
    expect(placeAt(`/spaces/${home.id}/more`)).toBeNull();
  });
});

describe("placeOfSpace", () => {
  it("opens the Inbox's and the Budget's own cards for them, and a space's for any other", () => {
    expect(placeOfSpace(inbox.id, [inbox, home])).toEqual({ kind: "inbox" });
    expect(placeOfSpace(budget.id, [inbox, budget, home])).toEqual({ kind: "budget" });
    expect(placeOfSpace(home.id, [inbox, home])).toEqual({ kind: "space", spaceId: home.id });
  });

  it("opens a space's card for a space it doesn't know, such as an archived one", () => {
    expect(placeOfSpace("019a8f4e-5c00-7000-8000-0000000000ff", [inbox])).toEqual({
      kind: "space",
      spaceId: "019a8f4e-5c00-7000-8000-0000000000ff",
    });
  });
});
