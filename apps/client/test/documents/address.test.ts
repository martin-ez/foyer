import { describe, expect, it } from "vitest";
import { addressOf, homeAt, pageAt } from "../../src/documents/frame/address";

describe("the address of a page", () => {
  it.each(["today", "8f2b1c", "a/b c"])("names the page %s and nothing else", (id) => {
    expect(pageAt(addressOf(id, "/new/today"))).toBe(id);
    expect(pageAt(addressOf(id, "/today"))).toBe(id);
  });

  it("stays at the address the app is open at", () => {
    expect(addressOf("today", "/new")).toBe("/new/today");
    expect(addressOf("today", "/")).toBe("/today");
    expect(homeAt("/new/calendar")).toBe("/new");
    expect(homeAt("/calendar")).toBe("/");
  });

  it.each(["/new", "/new/", "/"])("names no page at %s", (pathname) => {
    expect(pageAt(pathname)).toBeNull();
  });

  it("names no page when it can't be read", () => {
    expect(pageAt("/new/%E0%A4%A")).toBeNull();
    expect(pageAt("/%E0%A4%A")).toBeNull();
  });
});
