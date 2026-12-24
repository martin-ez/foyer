import { readFileSync } from "node:fs";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coloursIn } from "../../src/documents/design/colours";
import type { Look } from "../../src/documents/settings/look";

const page = readFileSync(path.join(import.meta.dirname, "../../public/index.html"), "utf8");
const [, script = ""] = page.match(/<script>([\s\S]*?)<\/script>/) ?? [];

let kept: Map<string, string>;

beforeEach(() => {
  vi.resetModules();
  kept = new Map();
  vi.stubGlobal("window", { addEventListener: () => {} });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function statusBarOnceServed({ deviceIsDark }: { deviceIsDark: boolean }): string {
  const [, content = ""] = page.match(/<meta name="theme-color" content="([^"]+)"/) ?? [];
  const statusBar = { content };
  runInNewContext(script, {
    get localStorage() {
      return localStorage;
    },
    matchMedia: () => ({ matches: deviceIsDark }),
    document: {
      documentElement: { classList: { add: () => {} } },
      querySelector: () => statusBar,
    },
  });
  return statusBar.content.toUpperCase();
}

describe("the page, before the app's code has run", () => {
  it.each<[Look, boolean]>([
    ["device", true],
    ["device", false],
    ["dark", true],
    ["dark", false],
    ["light", true],
    ["light", false],
  ])("is as Foyer will be, with %s chosen and the device's dark mode %s", async (chosen, dark) => {
    const { chooseLook, isDark } = await import("../../src/documents/settings/look");
    chooseLook(chosen);
    const { paper } = coloursIn(isDark(chosen, dark));
    expect(statusBarOnceServed({ deviceIsDark: dark })).toBe(paper);
  });

  it("is like the device in a browser that keeps nothing", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("The browser keeps nothing");
      },
    });
    expect(statusBarOnceServed({ deviceIsDark: true })).toBe(coloursIn(true).paper);
  });

  it("has the design's paper and desk, light and dark, and no other colour", () => {
    const written = page.match(/#[0-9a-f]{6}\b/gi)?.map((colour) => colour.toUpperCase());
    const designs = [coloursIn(false), coloursIn(true)].flatMap(({ paper, desk }) => [paper, desk]);
    expect(new Set(written)).toEqual(new Set(designs));
  });
});
