import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { whySignInFailed } from "../../src/documents/signing-in";

let address: URL;

beforeEach(() => {
  vi.stubGlobal("window", {
    get location() {
      return { href: address.href };
    },
    history: {
      state: null,
      replaceState: (_: unknown, __: string, to: string | URL) => {
        address = new URL(to, address);
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("whySignInFailed", () => {
  it("gives the backend's name for it once, and leaves the rest of the address", () => {
    address = new URL("https://foyer.example/settings?sign-in-error=not-in-household&page=paint");

    expect(whySignInFailed()).toBe("not-in-household");

    expect(address.href).toBe("https://foyer.example/settings?page=paint");
    expect(whySignInFailed()).toBeUndefined();
  });

  it("gives nothing when nobody just tried", () => {
    address = new URL("https://foyer.example/today");

    expect(whySignInFailed()).toBeUndefined();
    expect(address.href).toBe("https://foyer.example/today");
  });
});
