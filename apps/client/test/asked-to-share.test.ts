import { newId, sharingPath } from "@foyer/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askedToShare, sharingAddress } from "../src/household/asked-to-share";

function openAt(address: string) {
  vi.stubGlobal("window", { location: new URL(address, "https://foyer.example") });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the address that asks whether to share a space", () => {
  const spaceId = newId();

  it.each([
    [sharingPath(spaceId), spaceId],
    [`/${spaceId}`, null],
    ["/?share", null],
    ["/", null],
  ])("at %s, asks for %j", (address, asked) => {
    openAt(address);

    expect(askedToShare()).toBe(asked);
  });

  it("is where someone comes back to after signing in", () => {
    openAt(sharingAddress(spaceId));

    expect(askedToShare()).toBe(spaceId);
  });
});
