import type { ZoomStep } from "./zoom-steps";

/** What the keys that zoom a page do to it: a step closer, a step back, or to a step. */
export type ZoomKeys = {
  stepOn: () => void;
  stepBack: () => void;
  moveTo: (step: ZoomStep) => void;
};

/** Zooms the page with ⌘+, ⌘− and ⌘0 while `on`, which the iPad app doesn't hear yet. */
export function useZoomKeys(_zoom: ZoomKeys, _on: boolean): void {}
