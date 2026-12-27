import { Store } from "../frame/store";

/** For a trial alone: which of the two paints on this iPad until Foyer is closed. */
export const paintedBy = new Store<"Swift" | "Skia">("Swift");

/** How long Skia took to load, once it has: its code, then its shaders. */
export const skiaOpened = { code: 0, shaders: 0 };

let loaded: typeof import("./skia-painted-view") | null = null;

/** Skia's painter and its view, loaded only once it's asked for, to time that. */
export function skia(): typeof import("./skia-painted-view") {
  if (loaded) return loaded;
  const since = performance.now();
  loaded = require("./skia-painted-view") as typeof import("./skia-painted-view");
  skiaOpened.code = performance.now() - since;
  loaded.skiaPainter();
  skiaOpened.shaders = performance.now() - since - skiaOpened.code;
  return loaded;
}
