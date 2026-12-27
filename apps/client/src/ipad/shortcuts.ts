import type { Shortcut } from "../../modules/documents/ipad-only";

/** The keys of a keyboard that do something in Foyer. */
export const shortcuts: Shortcut[] = [
  { key: "k", meta: true, title: "Search", when: "always" },
  { key: "z", meta: true, title: "Undo the last thing", when: "page" },
  { key: "Enter", meta: true, title: "Open its page", when: "row" },
  { key: "d", meta: true, title: "Give it a date", when: "words" },
  { key: "b", meta: true, title: "Bold", when: "words" },
  { key: "i", meta: true, title: "Italic", when: "words" },
  { key: "Tab", title: "Put it inside the one above", when: "row" },
  { key: "Tab", shift: true, title: "Take it out", when: "row" },
  { key: "ArrowUp", alt: true, title: "Move it up", when: "row" },
  { key: "ArrowDown", alt: true, title: "Move it down", when: "row" },
  { key: "Escape", when: "always" },
];
