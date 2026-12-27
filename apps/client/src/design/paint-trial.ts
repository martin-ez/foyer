import { Store } from "../frame/store";

/** Who paints on this iPad. */
export type PaintedBy = "Swift" | "Skia";

const key = "foyer-paint-trial";
const chosen = localStorage.getItem(key) ?? process.env.EXPO_PUBLIC_PAINTER;

/** Which of the two painted when Foyer opened. */
export const paintedAtFirst: PaintedBy = chosen === "Skia" ? "Skia" : "Swift";

/** For a trial alone: which of the two paints on this iPad. */
export const paintedBy = new Store<PaintedBy>(paintedAtFirst);

/** Has `by` paint from now on, also once Foyer opens again. */
export function choosePainter(by: PaintedBy) {
  localStorage.setItem(key, by);
  paintedBy.set(by);
}

/** How long Skia took the first time, once it has: to load its code and its shaders, then how long its
 *  first paintings held the app. And how many paintings it has shown. */
export const skiaTook = { code: 0, shaders: 0, held: 0, shown: 0 };

let loaded: typeof import("./skia-painted-view") | null = null;

/** Skia's painter and its view, loaded only once it's asked for, to time that. */
export function skia(): typeof import("./skia-painted-view") {
  if (loaded) return loaded;
  const since = performance.now();
  loaded = require("./skia-painted-view") as typeof import("./skia-painted-view");
  skiaTook.code = performance.now() - since;
  loaded.skiaPainter();
  skiaTook.shaders = performance.now() - since - skiaTook.code;
  return loaded;
}
