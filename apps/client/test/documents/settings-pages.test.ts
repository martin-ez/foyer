import { describe, expect, it } from "vitest";
import {
  connectionAt,
  connectionPageId,
  settingsFacts,
  settingsIds,
  wayInSettings,
} from "../../src/documents/settings/pages";

describe("Settings and its pages", () => {
  it("opens each of its pages from Settings, so Back returns there", () => {
    const { settings, newKey: _, ...pages } = settingsIds;
    expect(wayInSettings(settings)?.map(({ id }) => id)).toEqual([settings]);
    for (const id of Object.values(pages)) {
      expect(wayInSettings(id)?.map((step) => step.id)).toEqual([settings, id]);
    }
  });

  it("opens a new key and each connected app from their list", () => {
    const { settings, connectedApps, newKey } = settingsIds;
    for (const id of [newKey, connectionPageId("0190")]) {
      expect(wayInSettings(id)?.map((step) => step.id)).toEqual([settings, connectedApps, id]);
    }
  });

  it("calls the page of a connected app by its name, once that's known", () => {
    const id = connectionPageId("0190");
    expect(connectionAt(id)).toBe("0190");
    expect(settingsFacts(id, "Sam’s laptop")?.name).toBe("Sam’s laptop");
    expect(settingsFacts(id)?.name).toBe("Connected app");
    expect(connectionAt(settingsIds.connectedApps)).toBeNull();
  });

  it("knows its own pages and no other", () => {
    expect(Object.values(settingsIds).map((id) => settingsFacts(id)?.name)).toEqual([
      "Settings",
      "Paint",
      "Other calendars",
      "Shortcut",
      "Connected apps",
      "New key",
      "All limits",
    ]);
    for (const id of ["today", "toString", "constructor"]) {
      expect(settingsFacts(id)).toBeNull();
      expect(wayInSettings(id)).toBeNull();
    }
  });
});
