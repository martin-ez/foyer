import { describe, expect, it } from "vitest";
import { settingsFacts, settingsIds, wayInSettings } from "../../src/documents/settings/pages";

describe("Settings and its pages", () => {
  it("opens each of its pages from Settings, so Back returns there", () => {
    const { settings, paint, otherCalendars, limits } = settingsIds;
    expect(wayInSettings(settings)?.map(({ id }) => id)).toEqual([settings]);
    for (const id of [paint, otherCalendars, limits]) {
      expect(wayInSettings(id)?.map((step) => step.id)).toEqual([settings, id]);
    }
  });

  it("knows its own pages and no other", () => {
    expect(Object.values(settingsIds).map((id) => settingsFacts(id)?.name)).toEqual([
      "Settings",
      "Paint",
      "Other calendars",
      "All limits",
    ]);
    for (const id of ["today", "toString", "constructor"]) {
      expect(settingsFacts(id)).toBeNull();
      expect(wayInSettings(id)).toBeNull();
    }
  });
});
