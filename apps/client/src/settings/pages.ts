import type { PageFacts } from "../frame/library";
import type { Step, Trail } from "../frame/trail";

/** The ids of Settings and of its own pages, as their addresses name them. */
export const settingsIds = {
  settings: "settings",
  paint: "paint",
  otherCalendars: "other-calendars",
  shortcut: "shortcut",
  connectedApps: "connected-apps",
  newKey: "new-key",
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
  [
    settingsIds.connectedApps,
    { name: "Connected apps", hue: "slate", seed: "me_apps", kind: "item" },
  ],
  [settingsIds.newKey, { name: "New key", hue: "slate", seed: "me_key", kind: "item" }],
  [settingsIds.limits, { name: "All limits", hue: "slate", seed: "me_use", kind: "item" }],
]);

const ofConnection = "connection-";

/** The id of the page of a program that someone connected, by the connection's own id. */
export function connectionPageId(connectionId: string): string {
  return ofConnection + connectionId;
}

/** The id of the connection whose page this is, or null for any other page. */
export function connectionAt(id: string): string | null {
  return id.startsWith(ofConnection) ? id.slice(ofConnection.length) : null;
}

/** What the frame needs to know of Settings or one of its own pages, or null for any other page. The
 *  page of a connection is called `connectionName`. */
export function settingsFacts(id: string, connectionName = "Connected app"): PageFacts | null {
  if (connectionAt(id) !== null) {
    return { name: connectionName, hue: "slate", seed: id, kind: "item" };
  }
  return pages.get(id) ?? null;
}

/** The way to Settings or one of its own pages, or null for any other page. */
export function wayInSettings(id: string): Trail | null {
  if (settingsFacts(id) === null) return null;
  const { settings, connectedApps, newKey } = settingsIds;
  const above = id === newKey || connectionAt(id) !== null ? [connectedApps] : [];
  const below = id === settings ? [] : [...above, id];
  return [{ id: settings, way: "place" }, ...below.map((each): Step => ({ id: each, way: "row" }))];
}
