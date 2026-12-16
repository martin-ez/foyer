import { beforeEach, describe, expect, it, vi } from "vitest";

let holds: typeof import("../src/shell/reload-holds");

beforeEach(async () => {
  vi.resetModules();
  holds = await import("../src/shell/reload-holds");
});

describe("reload holds", () => {
  it("hold the reload until every one lets go", () => {
    const sheet = holds.holdReload();
    const layer = holds.holdReload();

    sheet();
    expect(holds.reloadHeld()).toBe(true);
    layer();

    expect(holds.reloadHeld()).toBe(false);
  });

  it("tell once when the last one lets go, however often it lets go", () => {
    const freed = vi.fn();
    holds.whenReloadFreed(freed);
    const sheet = holds.holdReload();

    sheet();
    sheet();

    expect(freed).toHaveBeenCalledOnce();
  });

  it("stop telling once asked to", () => {
    const freed = vi.fn();
    const stop = holds.whenReloadFreed(freed);
    const sheet = holds.holdReload();

    stop();
    sheet();

    expect(freed).not.toHaveBeenCalled();
  });
});
