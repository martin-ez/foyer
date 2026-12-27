import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { keepAppFiles } from "../src/app-files";
import type { holdReload } from "../src/frame/reloading";

const untilStill = 1000;

describe("keepAppFiles", () => {
  let keep: typeof keepAppFiles;
  let hold: typeof holdReload;
  let reload: ReturnType<typeof vi.fn>;
  let register: ReturnType<typeof vi.fn>;
  let update: ReturnType<typeof vi.fn>;
  let persist: ReturnType<typeof vi.fn>;
  let workers: { controller: object | null };
  let page: {
    visibilityState: string;
    activeElement: object | null;
    addEventListener: (type: string, then: () => void) => void;
  };
  let visibilityChanges: (() => void)[];
  let takeovers: (() => void)[];
  let standalone: boolean;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("__DEV__", false);
    vi.resetModules();
    keep = (await import("../src/app-files")).keepAppFiles;
    hold = (await import("../src/frame/reloading")).holdReload;
    reload = vi.fn();
    update = vi.fn(async () => undefined);
    register = vi.fn(async () => ({ update }));
    persist = vi.fn(async () => true);
    takeovers = [];
    workers = { controller: null };
    const serviceWorker = Object.assign(workers, {
      register,
      addEventListener: (type: string, then: () => void) => {
        if (type === "controllerchange") takeovers.push(then);
      },
    });
    vi.stubGlobal("navigator", { serviceWorker, storage: { persist } });
    visibilityChanges = [];
    page = {
      visibilityState: "visible",
      activeElement: null,
      addEventListener: (type, then) => {
        if (type === "visibilitychange") visibilityChanges.push(then);
      },
    };
    vi.stubGlobal("document", page);
    standalone = false;
    vi.stubGlobal("window", {
      location: { reload },
      matchMedia: (query: string) => ({
        matches: standalone && query === "(display-mode: standalone)",
      }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function seen(visibility: "visible" | "hidden") {
    page.visibilityState = visibility;
    for (const changed of visibilityChanges) changed();
  }

  function takenOver() {
    workers.controller = {};
    for (const then of takeovers) then();
  }

  async function keptAndOpen() {
    workers.controller = {};
    keep();
    await vi.advanceTimersByTimeAsync(untilStill);
  }

  it("keeps the app's files with the service worker deploys export, once the page is still", async () => {
    keep();
    expect(register).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(untilStill);

    expect(register).toHaveBeenCalledExactlyOnceWith("/sw.js");
  });

  it("looks for a new deploy as it opens, and each time the app comes back into sight", async () => {
    keep();
    await vi.advanceTimersByTimeAsync(untilStill);
    expect(update).toHaveBeenCalledOnce();

    seen("hidden");
    expect(update).toHaveBeenCalledOnce();
    seen("visible");

    expect(update).toHaveBeenCalledTimes(2);
  });

  it("keeps nothing in development builds", async () => {
    vi.stubGlobal("__DEV__", true);

    keep();
    await vi.advanceTimersByTimeAsync(untilStill);

    expect(register).not.toHaveBeenCalled();
  });

  it("doesn't look for deploys when the browser won't keep the files", async () => {
    register.mockRejectedValue(new DOMException("Refused", "SecurityError"));

    keep();
    await vi.advanceTimersByTimeAsync(untilStill);
    seen("visible");

    expect(update).not.toHaveBeenCalled();
  });

  it("carries on when looking for a deploy fails, as offline", async () => {
    update.mockRejectedValue(new TypeError("Failed to fetch"));

    keep();
    await vi.advanceTimersByTimeAsync(untilStill);
    seen("visible");

    expect(update).toHaveBeenCalledTimes(2);
  });

  it("reloads into a new deploy that took over once the app goes out of sight, not before", async () => {
    await keptAndOpen();

    takenOver();
    expect(reload).not.toHaveBeenCalled();
    seen("hidden");

    expect(reload).toHaveBeenCalledOnce();
  });

  it("reloads at once when a new deploy takes over while the app is out of sight", async () => {
    await keptAndOpen();
    seen("hidden");

    takenOver();

    expect(reload).toHaveBeenCalledOnce();
  });

  it("doesn't reload when it first keeps the files it opened with, only for a deploy after", async () => {
    keep();
    await vi.advanceTimersByTimeAsync(untilStill);
    takenOver();
    seen("hidden");
    expect(reload).not.toHaveBeenCalled();

    takenOver();

    expect(reload).toHaveBeenCalledOnce();
  });

  it("doesn't reload when going out of sight without a new deploy", async () => {
    await keptAndOpen();

    seen("hidden");

    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ["a text field", { tagName: "INPUT" }],
    ["a text area", { tagName: "TEXTAREA" }],
    ["editable text", { tagName: "DIV", isContentEditable: true }],
  ])(
    "waits to reload while someone is typing in %s, until the app next goes out of sight",
    async (_, field) => {
      await keptAndOpen();
      takenOver();
      page.activeElement = field;
      seen("hidden");
      expect(reload).not.toHaveBeenCalled();

      page.activeElement = { tagName: "BODY" };
      seen("visible");
      seen("hidden");

      expect(reload).toHaveBeenCalledOnce();
    },
  );

  it("waits to reload until nothing holds it, and the app next goes out of sight", async () => {
    await keptAndOpen();
    const letFirst = hold();
    const letSecond = hold();
    takenOver();
    letFirst();
    letFirst();
    seen("hidden");
    letSecond();
    expect(reload).not.toHaveBeenCalled();

    seen("visible");
    seen("hidden");

    expect(reload).toHaveBeenCalledOnce();
  });

  it.each([
    ["installed on the home screen", () => (standalone = true)],
    ["installed on an iPhone or iPad", () => Object.assign(navigator, { standalone: true })],
  ])("asks the browser to keep the files when %s", async (_, install) => {
    install();

    keep();
    await vi.advanceTimersByTimeAsync(untilStill);

    expect(persist).toHaveBeenCalledOnce();
  });

  it("still looks for deploys when installed in a browser that can't be asked to keep the files", async () => {
    standalone = true;
    vi.stubGlobal("navigator", { serviceWorker: navigator.serviceWorker, storage: {} });

    keep();
    await vi.advanceTimersByTimeAsync(untilStill);
    seen("visible");

    expect(update).toHaveBeenCalledTimes(2);
  });

  it("doesn't ask the browser to keep the files in a browser tab", async () => {
    keep();
    await vi.advanceTimersByTimeAsync(untilStill);

    expect(persist).not.toHaveBeenCalled();
  });
});
