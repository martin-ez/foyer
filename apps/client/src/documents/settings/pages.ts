import type { PageFacts } from "../frame/library";
import type { Trail } from "../frame/trail";

/** The ids of Settings and of its own pages, as their addresses name them. */
export const settingsIds = {
  settings: "settings",
  paint: "paint",
  otherCalendars: "other-calendars",
  shortcut: "shortcut",
  limits: "limits",
} as const;

const pages = new Map<string, PageFacts>([
  [settingsIds.settings, { name: "Settings", hue: "slate", seed: "me", kind: "place" }],
  [settingsIds.paint, { name: "Paint", hue: "slate", seed: "me_paint", kind: "place" }],
  [
    settingsIds.otherCalendars,
    { name: "Other calendars", hue: "slate", seed: "me_cals", kind: "item" },
  ],
  [settingsIds.shortcut, { name: "Shortcut", hue: "slate", seed: "me_shortcut", kind: "item" }],
  [settingsIds.limits, { name: "All limits", hue: "slate", seed: "me_use", kind: "item" }],
]);

/** What the frame needs to know of Settings or one of its own pages, or null for any other page. */
export function settingsFacts(id: string): PageFacts | null {
  return pages.get(id) ?? null;
}

/** The way to Settings or one of its own pages, or null for any other page. */
export function wayInSettings(id: string): Trail | null {
  if (!pages.has(id)) return null;
  const settings = { id: settingsIds.settings, way: "place" } as const;
  return id === settings.id ? [settings] : [settings, { id, way: "row" }];
}
