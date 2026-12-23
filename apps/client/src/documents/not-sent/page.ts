import type { PageFacts } from "../frame/library";
import type { Trail } from "../frame/trail";

/** The id of the page that lists what this device never sent, as its address names it. */
export const notSentId = "not-sent";

const facts: PageFacts = { name: "Not sent", hue: "slate", seed: notSentId, kind: "item" };

/** What the frame needs to know of the page `id` when it's the one of what was never sent. */
export function notSentFacts(id: string): PageFacts | null {
  return id === notSentId ? facts : null;
}

/** The way to the page `id` when it's the one of what was never sent, which opens from Today. */
export function wayToNotSent(id: string): Trail | null {
  if (id !== notSentId) return null;
  return [
    { id: "today", way: "place" },
    { id, way: "row" },
  ];
}
