import { afterEach, describe, expect, it, vi } from "vitest";
import {
  askedToConnect,
  connectAddress,
  leaveConnecting,
} from "../../src/documents/connect/asked-to-connect";

function openAt(address: string): { readonly address: string } {
  let at = new URL(address, "https://foyer.example");
  vi.stubGlobal("window", {
    get location() {
      return at;
    },
    history: {
      replaceState: (_: unknown, __: string, to: string) => {
        at = new URL(to, at);
      },
    },
  });
  return {
    get address() {
      return `${at.pathname}${at.search}`;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the address that connects an app", () => {
  it.each([
    ["/connect?code=KTRW-PLXN", "KTRW-PLXN"],
    ["/connect", ""],
    ["/today?code=KTRW-PLXN", null],
    ["/", null],
  ])("at %s, asks for the code %j", (address, code) => {
    openAt(address);

    expect(askedToConnect()).toBe(code);
  });

  it.each(["KTRW-PLXN", "", "a&b=c"])("brings back the code %j after signing in", (code) => {
    openAt(connectAddress(code));

    expect(askedToConnect()).toBe(code);
  });

  it("no longer asks once it's left", () => {
    const browser = openAt("/connect?code=KTRW-PLXN");

    leaveConnecting("/today");

    expect(browser.address).toBe("/today");
    expect(askedToConnect()).toBeNull();
  });
});
