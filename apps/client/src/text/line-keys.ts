/** What a key pressed while typing a line does to the lines. */
export type LineKey =
  | "return"
  | "stepIn"
  | "stepOut"
  | "backspace"
  | "moveUp"
  | "moveDown"
  | "pickUp"
  | "pickDown"
  | "up"
  | "down"
  | "bold"
  | "italic"
  | "tick"
  | "open"
  | "undo"
  | "escape";

/** A key pressed, with the modifiers held, as a browser's keyboard event has them. ⌘ is Control
 *  away from a Mac. */
export type KeyPress = {
  key: string;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
};

const commands: Record<string, LineKey> = { b: "bold", i: "italic", d: "tick", z: "undo" };

/** What a key does to typed lines, or null for one that types or moves the caret as usual. Up and
 *  down move the caret as usual too, unless a menu is open over the lines. */
export function lineKeyOf(press: KeyPress): LineKey | null {
  const command = press.metaKey === true || press.ctrlKey === true;
  const shift = press.shiftKey === true;
  const option = press.altKey === true;
  switch (press.key) {
    case "Enter":
      if (option) return null;
      return command ? (shift ? null : "open") : "return";
    case "Tab":
      if (command || option) return null;
      return shift ? "stepOut" : "stepIn";
    case "Backspace":
      return command || option || shift ? null : "backspace";
    case "ArrowUp":
    case "ArrowDown": {
      const up = press.key === "ArrowUp";
      if (option && !command && !shift) return up ? "moveUp" : "moveDown";
      if (shift && !command && !option) return up ? "pickUp" : "pickDown";
      if (!shift && !command && !option) return up ? "up" : "down";
      return null;
    }
    case "Escape":
      return "escape";
  }
  if (!command || option || shift) return null;
  return commands[press.key.toLowerCase()] ?? null;
}
