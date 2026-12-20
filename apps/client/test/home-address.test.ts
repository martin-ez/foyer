import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addressBeforeConnecting,
  keepAddressBeforeConnecting,
} from "../src/calendar/address-before-connecting.web";
import { openHomeAddress } from "../src/shell/first-view";
import { addressText, homeAddress } from "../src/shell/home-address";

vi.mock(
  "../src/calendar/address-before-connecting",
  () => import("../src/calendar/address-before-connecting.web"),
);

let browser: { location: URL; history: History; sessionStorage: Storage };

beforeEach(() => {
  const kept = new Map<string, string>();
  browser = {
    location: new URL("http://localhost:8787/"),
    history: {
      state: null,
      replaceState: (_state: unknown, _unused: string, address: string) => {
        browser.location = new URL(address, browser.location);
      },
    } as unknown as History,
    sessionStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      removeItem: (key: string) => kept.delete(key),
    } as unknown as Storage,
  };
  vi.stubGlobal("window", browser);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function openAt(address: string) {
  browser.location = new URL(address, "http://localhost:8787");
}

describe("openHomeAddress", () => {
  it("opens the first page on the Calendar, keeping what its address says", () => {
    openAt("/?span=week&date=2026-12-14#top");

    openHomeAddress();

    expect(browser.location.href).toBe(
      "http://localhost:8787/calendar?span=week&date=2026-12-14#top",
    );
  });

  it("comes back from Google to the view the web app left, keeping what both addresses say, once", () => {
    openAt("/spaces/019a8f4e?page=2");
    keepAddressBeforeConnecting();
    openAt("/?google-calendar-error=other-account");

    openHomeAddress();

    expect(browser.location.href).toBe(
      "http://localhost:8787/spaces/019a8f4e?page=2&google-calendar-error=other-account",
    );
    expect(addressBeforeConnecting()).toBeNull();
  });

  it("leaves the address of any other view as it is", () => {
    openAt("/budget?draft=1");

    openHomeAddress();

    expect(browser.location.href).toBe("http://localhost:8787/budget?draft=1");
  });
});

describe("addressBeforeConnecting on the web", () => {
  it("has no address to come back to when the browser keeps nothing", () => {
    const failing = () => {
      throw new DOMException("The browser keeps nothing", "SecurityError");
    };
    browser.sessionStorage = { getItem: failing, setItem: failing } as unknown as Storage;
    openAt("/budget");

    keepAddressBeforeConnecting();

    expect(addressBeforeConnecting()).toBeNull();
  });

  it("comes back only to an address of the app's own", () => {
    browser.location = new URL("http://localhost:8787//elsewhere.example/calendar");
    keepAddressBeforeConnecting();

    expect(addressBeforeConnecting()).toBeNull();
  });
});

describe("homeAddress", () => {
  it("opens the Calendar with what the first page's address says", () => {
    expect(homeAddress({ span: "month" }, null)).toEqual({
      pathname: "/calendar",
      params: { span: "month" },
    });
  });

  it("goes back to the view left for Google, whose address gives way to the first page's", () => {
    expect(homeAddress({ span: "month" }, "/calendar?span=week&date=2026-12-14")).toEqual({
      pathname: "/calendar",
      params: { span: "month", date: "2026-12-14" },
    });
  });
});

describe("addressText", () => {
  it("writes the path alone when the query says nothing", () => {
    expect(addressText({ pathname: "/calendar", params: {} })).toBe("/calendar");
  });

  it("writes each value a query gives a name, and leaves out a name without one", () => {
    const params = { tag: ["a", "b"], open: "1", week: undefined };
    expect(addressText({ pathname: "/inbox", params })).toBe("/inbox?tag=a&tag=b&open=1");
  });
});
