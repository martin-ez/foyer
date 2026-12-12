import { afterEach, describe, expect, it, vi } from "vitest";
import * as onTheIPad from "../src/page/kept-zoom";
import * as inTheBrowser from "../src/page/kept-zoom.web";

const keychain = vi.hoisted(() => new Map<string, string>());
const refusing = vi.hoisted(() => ({ value: false }));

vi.mock("expo-secure-store", () => ({
  getItem: (key: string) => {
    if (refusing.value) throw new Error("The Keychain is locked.");
    return keychain.get(key) ?? null;
  },
  setItemAsync: async (key: string, value: string) => {
    if (refusing.value) throw new Error("The Keychain is locked.");
    keychain.set(key, value);
  },
}));

function browserStorage(refuses = false): Storage {
  const kept = new Map<string, string>();
  const refuse = () => {
    if (refuses) throw new Error("Storage is off.");
  };
  return {
    get length() {
      return kept.size;
    },
    clear: () => kept.clear(),
    key: (index) => [...kept.keys()][index] ?? null,
    getItem: (key) => {
      refuse();
      return kept.get(key) ?? null;
    },
    setItem: (key, value) => {
      refuse();
      kept.set(key, value);
    },
    removeItem: (key) => kept.delete(key),
  };
}

afterEach(() => {
  keychain.clear();
  refusing.value = false;
  vi.unstubAllGlobals();
});

describe("the zoom a device keeps for each kind of page", () => {
  it("keeps the step each kind of page was left at on the iPad", async () => {
    await onTheIPad.keepZoom("day", "edge");
    await onTheIPad.keepZoom("notebook", "across");

    expect(onTheIPad.readKeptZoom("day")).toBe("edge");
    expect(onTheIPad.readKeptZoom("notebook")).toBe("across");
  });

  it("keeps the Calendar's week apart from its day's page", async () => {
    await onTheIPad.keepZoom("week", "edge");
    await onTheIPad.keepZoom("day", "fitted");

    expect(onTheIPad.readKeptZoom("week")).toBe("edge");
    expect(onTheIPad.readKeptZoom("day")).toBe("fitted");
  });

  it("keeps the last step a kind of page was left at", async () => {
    await onTheIPad.keepZoom("day", "edge");
    await onTheIPad.keepZoom("day", "fitted");

    expect(onTheIPad.readKeptZoom("day")).toBe("fitted");
  });

  it("has none for a kind of page never left at a step, or when the Keychain can't be read", async () => {
    expect(onTheIPad.readKeptZoom("day")).toBeNull();

    refusing.value = true;
    await onTheIPad.keepZoom("day", "edge");

    expect(onTheIPad.readKeptZoom("day")).toBeNull();
  });

  it("keeps the step each kind of page was left at in the browser", async () => {
    vi.stubGlobal("localStorage", browserStorage());

    await inTheBrowser.keepZoom("day", "across");
    await inTheBrowser.keepZoom("notebook", "edge");

    expect(inTheBrowser.readKeptZoom("day")).toBe("across");
    expect(inTheBrowser.readKeptZoom("notebook")).toBe("edge");
  });

  it("has none in a browser that keeps nothing", async () => {
    vi.stubGlobal("localStorage", browserStorage(true));

    await inTheBrowser.keepZoom("day", "edge");

    expect(inTheBrowser.readKeptZoom("day")).toBeNull();
  });
});
