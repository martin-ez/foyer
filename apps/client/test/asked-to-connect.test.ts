import { afterEach, describe, expect, it, vi } from "vitest";
import {
  answerApp,
  askedToConnect,
  connectAddress,
  leaveConnecting,
} from "../src/connect/asked-to-connect";

function openAt(address: string): { readonly address: string } {
  let at = new URL(address, "https://foyer.example");
  vi.stubGlobal("window", {
    get location() {
      const { pathname, search } = at;
      const assign = (to: string) => {
        at = new URL(to, at);
      };
      return { pathname, search, assign };
    },
    history: {
      replaceState: (_: unknown, __: string, to: string) => {
        at = new URL(to, at);
      },
    },
  });
  return {
    get address() {
      return at.origin === "https://foyer.example" ? `${at.pathname}${at.search}` : at.href;
    },
  };
}

const fromClaude =
  "response_type=code&client_id=https%3A%2F%2Fclaude.ai%2Foauth%2Fmcp-oauth-client-metadata&state=a%2Bb%3D&code=x";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the address that connects an app", () => {
  it.each([
    ["/connect?code=KTRW-PLXN", { by: "code", code: "KTRW-PLXN" }],
    ["/connect", { by: "code", code: "" }],
    [`/connect?${fromClaude}`, { by: "itself", query: fromClaude }],
    ["/today?code=KTRW-PLXN", null],
    [`/today?${fromClaude}`, null],
    ["/", null],
  ])("at %s, asks for %j", (address, asked) => {
    openAt(address);

    expect(askedToConnect()).toEqual(asked);
  });

  it.each([
    { by: "code" as const, code: "KTRW-PLXN" },
    { by: "code" as const, code: "" },
    { by: "code" as const, code: "a&b=c" },
    { by: "itself" as const, query: fromClaude },
  ])("asks for %j again after signing in", (asked) => {
    openAt(connectAddress(asked));

    expect(askedToConnect()).toEqual(asked);
  });

  it("no longer asks once it's left", () => {
    const browser = openAt("/connect?code=KTRW-PLXN");

    leaveConnecting("/today");

    expect(browser.address).toBe("/today");
    expect(askedToConnect()).toBeNull();
  });

  it("opens the app's own address to answer it", () => {
    const browser = openAt(`/connect?${fromClaude}`);

    answerApp("https://claude.ai/api/mcp/auth_callback?code=yes");

    expect(browser.address).toBe("https://claude.ai/api/mcp/auth_callback?code=yes");
  });
});
