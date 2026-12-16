import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stillAfterMilliseconds } from "../src/design/stillness";
import {
  checkFailedFile,
  fileThatFailedToLoad,
  type keepAppFiles,
  reloadForFile,
} from "../src/shell/app-files.web";

const tasksFile = "https://foyer.example/_expo/static/js/web/tasks-8e5d33f4.js";
const notebookFile = "https://foyer.example/_expo/static/js/web/notebook-51f74605.js";

function failedLoadOf(file: string): Error {
  return Object.assign(new Error(`Loading module ${file} failed.`), {
    name: "AsyncRequireError",
    request: file,
  });
}

function storageKeepingNothing(): Storage {
  const failing = () => {
    throw new DOMException("The browser keeps nothing", "SecurityError");
  };
  return { getItem: failing, setItem: failing } as unknown as Storage;
}

let reload: ReturnType<typeof vi.fn>;

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  reload = vi.fn();
  vi.stubGlobal("window", { location: { reload } });
  serverAnswers();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function serverAnswers(status = 404) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status })),
  );
}

function deviceIsOffline() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }),
  );
}

describe("fileThatFailedToLoad", () => {
  it("finds the file that a failed load of the app's files names", () => {
    expect(fileThatFailedToLoad(failedLoadOf(tasksFile))).toBe(tasksFile);
  });

  it.each([
    ["another error", new Error("Cannot read properties of undefined")],
    [
      "a failed load naming no file",
      Object.assign(new Error("failed"), { name: "AsyncRequireError" }),
    ],
    ["something thrown that isn't an error", "failed"],
  ])("ignores %s", (_, error) => {
    expect(fileThatFailedToLoad(error)).toBeNull();
  });
});

describe("checkFailedFile", () => {
  it.each([404, 200])("reloads when the server answers %i for the file", async (status) => {
    serverAnswers(status);

    expect(await checkFailedFile(tasksFile)).toBe("reload");
  });

  it("says the device is offline when the server can't be reached", async () => {
    deviceIsOffline();

    expect(await checkFailedFile(tasksFile)).toBe("offline");
  });

  it("says the file is missing once the tab has reloaded for it", async () => {
    reloadForFile(tasksFile);

    expect(await checkFailedFile(tasksFile)).toBe("missing");
  });

  it("still reloads for another file after reloading for one", async () => {
    reloadForFile(tasksFile);

    expect(await checkFailedFile(notebookFile)).toBe("reload");
  });

  it("still reloads when the browser keeps nothing", async () => {
    vi.stubGlobal("sessionStorage", storageKeepingNothing());

    expect(await checkFailedFile(tasksFile)).toBe("reload");
  });
});

describe("reloadForFile", () => {
  it("reloads the app", () => {
    expect(reloadForFile(tasksFile)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("doesn't reload when the browser can't remember the file, so it can't reload forever", () => {
    vi.stubGlobal("sessionStorage", storageKeepingNothing());

    expect(reloadForFile(tasksFile)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("keepAppFiles", () => {
  let keep: typeof keepAppFiles;
  let holdReload: () => () => void;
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
    keep = (await import("../src/shell/app-files.web")).keepAppFiles;
    holdReload = (await import("../src/shell/reload-holds")).holdReload;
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
    await vi.advanceTimersByTimeAsync(stillAfterMilliseconds);
  }

  it("keeps the app's files with the service worker deploys export, once the page is still", async () => {
    keep();
    expect(register).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(stillAfterMilliseconds);

    expect(register).toHaveBeenCalledExactlyOnceWith("/sw.js");
  });

  it("looks for a new deploy as it opens, and each time the app comes back into sight", async () => {
    keep();
    await vi.advanceTimersByTimeAsync(stillAfterMilliseconds);
    expect(update).toHaveBeenCalledOnce();

    seen("hidden");
    expect(update).toHaveBeenCalledOnce();
    seen("visible");

    expect(update).toHaveBeenCalledTimes(2);
  });

  it("keeps nothing in development builds", async () => {
    vi.stubGlobal("__DEV__", true);

    keep();
    await vi.advanceTimersByTimeAsync(stillAfterMilliseconds);

    expect(register).not.toHaveBeenCalled();
  });

  it("doesn't look for deploys when the browser won't keep the files", async () => {
    register.mockRejectedValue(new DOMException("Refused", "SecurityError"));

    keep();
    await vi.advanceTimersByTimeAsync(stillAfterMilliseconds);
    seen("visible");

    expect(update).not.toHaveBeenCalled();
  });

  it("carries on when looking for a deploy fails, as offline", async () => {
    update.mockRejectedValue(new TypeError("Failed to fetch"));

    keep();
    await vi.advanceTimersByTimeAsync(stillAfterMilliseconds);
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
    await vi.advanceTimersByTimeAsync(stillAfterMilliseconds);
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

  it("waits to reload while something holds it, and reloads once the last hold lets go", async () => {
    await keptAndOpen();
    const sheet = holdReload();
    const unsaved = holdReload();
    takenOver();
    seen("hidden");
    sheet();
    expect(reload).not.toHaveBeenCalled();

    unsaved();

    expect(reload).toHaveBeenCalledOnce();
  });

  it("doesn't reload when a hold lets go while the app is in sight", async () => {
    await keptAndOpen();
    const sheet = holdReload();
    takenOver();

    sheet();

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

  it.each([
    ["installed on the home screen", () => (standalone = true)],
    ["installed on an iPhone or iPad", () => Object.assign(navigator, { standalone: true })],
  ])("asks the browser to keep the files when %s", async (_, install) => {
    install();

    keep();
    await vi.advanceTimersByTimeAsync(stillAfterMilliseconds);

    expect(persist).toHaveBeenCalledOnce();
  });

  it("still looks for deploys when installed in a browser that can't be asked to keep the files", async () => {
    standalone = true;
    vi.stubGlobal("navigator", { serviceWorker: navigator.serviceWorker, storage: {} });

    keep();
    await vi.advanceTimersByTimeAsync(stillAfterMilliseconds);
    seen("visible");

    expect(update).toHaveBeenCalledTimes(2);
  });

  it("doesn't ask the browser to keep the files in a browser tab", async () => {
    keep();
    await vi.advanceTimersByTimeAsync(stillAfterMilliseconds);

    expect(persist).not.toHaveBeenCalled();
  });
});
