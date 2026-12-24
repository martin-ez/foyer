/** A key someone pressed, as a browser's keyboard event says it. */
export type Key = Pick<
  KeyboardEvent,
  "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "repeat"
>;

/** A key that reached the page, once what has the focus had its turn. Whoever does something with it
 *  prevents its default. */
export type PageKey = Key & Pick<KeyboardEvent, "target" | "defaultPrevented" | "preventDefault">;
