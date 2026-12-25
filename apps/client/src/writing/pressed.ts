import type { Key } from "../frame/key";
import type { PageParts } from "../frame/parts";
import type { At, Editor } from "./editor";
import { lineBeside } from "./line-beside";
import { isUndo } from "./undo-key";

/** Does what a key does in a row or a title beside typing in it, with the words between `from` and
 *  `to` chosen there, and says whether it did anything. */
export function pressedIn(
  editor: Editor,
  parts: PageParts,
  at: At,
  pressed: Key,
  { from, to }: { from: number; to: number },
): boolean {
  const { key, metaKey, ctrlKey, altKey, shiftKey, repeat } = pressed;
  editor.choose(at.id, from, to);
  if (isUndo(pressed)) return done(editor.takeBack());
  if (metaKey || ctrlKey) {
    const name = key.toLowerCase();
    if (!altKey && !shiftKey && name === "d") return done(editor.giveDate());
    if (!altKey && !shiftKey && name === "enter") return done(editor.goInto());
    const style = ({ b: "bold", i: "italic" } as const)[name];
    return style !== undefined && done(editor.setStyle(style));
  }
  if (!at.isTitle && key === "Tab" && !altKey) {
    return done(shiftKey ? editor.takeOut() : editor.putInside());
  }
  const way = ({ ArrowUp: "up", ArrowDown: "down" } as const)[key];
  if (!at.isTitle && altKey && !shiftKey && way) return done(editor.step(way));
  if (altKey || (shiftKey && key !== "Enter")) return false;
  if (editor.press(key, repeat)) return true;
  if (!way || from !== to) return false;
  const here = { id: at.isTitle ? null : at.id, caret: from };
  const next = lineBeside(parts, here, way, (id) => editor.canWriteRow(id));
  return next !== null && done(editor.goToRow(at.paper, next.id, next.caret));
}

function done(_: unknown): true {
  return true;
}
