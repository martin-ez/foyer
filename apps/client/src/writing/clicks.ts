import { linkedItem } from "@foyer/shared";
import { elementOf } from "../design/moved-view";
import { useColumn } from "../frame/column";
import { useFrame } from "../frame/frame-context";
import type { Step } from "../frame/trail";
import { placeIn } from "./caret-place";
import { usesMouse } from "./desk";
import type { At } from "./editor";
import { useEditor } from "./editor-context";
import { isDots } from "./row-pieces";
import type { RowViews } from "./row-place";
import type { Piece } from "./words";

/** What a click with a mouse does on the row of an item on a wide screen: it puts the caret in its
 *  name where it falls, and opens its page beside. Gives false where a click is a tap like any
 *  other. */
export function useClickOnItem(
  at: At,
  parts: RowViews,
  way: Exclude<Step["way"], "place">,
  place: string,
): (event: MouseEvent) => boolean {
  const editor = useEditor();
  const column = useColumn();
  const { open } = useFrame();
  return ({ target, clientX, clientY }) => {
    if (!column || !usesMouse()) return false;
    const isInField = target instanceof HTMLTextAreaElement;
    if (isInField && target.selectionEnd > target.selectionStart) return true;
    if (!isInField && parts.name.current && editor.canWrite(at.id)) {
      editor.goTo(at, placeIn(elementOf(parts.name.current), clientX, clientY));
    }
    open(at.id, way, place, true);
    return true;
  };
}

/** What a tap does in a row whose words take no touches until someone types on its page: it puts the
 *  caret where it falls in them, which are `length` characters long. One on nothing in particular, as
 *  on the iPad and Android, is beside the words, so it does in the row with the caret too. */
export function useTapOnWords(
  at: At,
  parts: RowViews,
): (event: MouseEvent, length: number) => void {
  const editor = useEditor();
  return ({ target, clientX, clientY }, length) => {
    if ((target && editor.on.get()?.id === at.id) || !parts.name.current || isDots(target)) return;
    if (target instanceof Element && target.closest("a, [role=button]")) return;
    const place = placeIn(elementOf(parts.name.current), clientX, clientY);
    editor.goTo(at, Math.min(place, length));
  };
}

/** What a click with a mouse does in words someone types in on a wide screen: on those that link
 *  something, it opens that beside. */
export function useClickOnLinks(at: At): (event: MouseEvent, pieces: readonly Piece[]) => void {
  const column = useColumn();
  const { open } = useFrame();
  return ({ target }, pieces) => {
    if (!column || !usesMouse() || !(target instanceof HTMLTextAreaElement)) return;
    const { selectionStart, selectionEnd } = target;
    const id = selectionStart === selectionEnd ? linkAt(pieces, selectionStart) : null;
    if (id !== null) open(id, "link", at.id, true);
  };
}

function linkAt(pieces: readonly Piece[], place: number): string | null {
  let end = 0;
  for (const { shown, whole, marks } of pieces) {
    const start = end;
    end += shown.length;
    if (whole && place > start && place < end) return linkedItem(marks.at(-1) ?? "");
  }
  return null;
}
