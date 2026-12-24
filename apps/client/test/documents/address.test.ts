import { describe, expect, it } from "vitest";
import { addressNow, addressOf, pageAt } from "../../src/documents/frame/address";

describe("the address of a page", () => {
  it.each(["today", "8f2b1c", "a/b c"])("names the page %s and nothing else", (id) => {
    expect(pageAt(addressOf(id))).toBe(id);
  });

  it("names no page where the app opens", () => {
    expect(pageAt("/")).toBeNull();
  });

  it("names no page when it can't be read", () => {
    expect(pageAt("/%E0%A4%A")).toBeNull();
  });
});

describe("where an address leads now", () => {
  const space = "019a8f4e-5c00-7000-8000-0000000000a2";
  const item = "019a8f4e-5c00-7000-8000-0000000000b1";
  const now = (address: string, wrote = false) =>
    addressNow(new URL(address, "https://foyer.example"), { wrote });

  it.each([
    ["/new", "/"],
    ["/new/", "/"],
    ["/new/calendar", "/calendar"],
    [`/new/${item}`, `/${item}`],
    ["/new/settings?sign-in-error=failed", "/settings?sign-in-error=failed"],
  ])("is the same page for %s, from while this app was at /new", (address, leads) => {
    expect(now(address)).toBe(leads);
  });

  it.each([
    [`/spaces/${space}`, `/${space}`],
    [`/spaces/${space}?open=${space}&open=${item}`, `/${item}`],
    [`/inbox?open=${item}`, `/${item}`],
    [`/calendar?open=${item}`, `/${item}`],
  ])("is the same page for %s, from the paper app", (address, leads) => {
    expect(now(address)).toBe(leads);
  });

  it.each([
    ["/calendar", "/"],
    ["/calendar?span=week", "/?span=week"],
  ])("only opens the app for %s, where the paper app started", (address, leads) => {
    expect(now(address)).toBe(leads);
  });

  it.each(["/calendar", "/2026-12-24", `/${item}`])("is %s itself once this app wrote it", (at) => {
    expect(now(at, true)).toBe(at);
  });

  it("still leaves /new for a page this app wrote there", () => {
    expect(now("/new/calendar", true)).toBe("/calendar");
  });

  it.each(["/", "/today", "/news", "/spaces", `/${item}`, "/?sign-in-error=failed"])(
    "is %s itself for one of this app's",
    (address) => {
      expect(now(address)).toBe(address);
    },
  );

  it.each(["/new//elsewhere.example", "/?open=/elsewhere.example", "/spaces//elsewhere.example"])(
    "never leaves Foyer, as from %s",
    (address) => {
      expect(new URL(now(address), "https://foyer.example").host).toBe("foyer.example");
    },
  );
});
