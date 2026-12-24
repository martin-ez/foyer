import { useLayoutEffect } from "react";
import type { PageParts } from "../frame/parts";
import { boxAt, placeIn } from "./caret-place";
import type { At } from "./editor";

/** Counts the title of a page among the lines ↑ and ↓ go between, while it has a field. */
export function useTitleAmongLines({ title }: PageParts, { isTitle }: At) {
  useLayoutEffect(() => {
    if (!isTitle) return;
    title.isWritten = true;
    return () => {
      title.isWritten = false;
    };
  }, [title, isTitle]);
}

/** Where ↑ or ↓ takes the caret from the words of a row or a title: into the nearest line above or
 *  below that someone can write in, right under where it was. It's null while there are still words
 *  of the same line that way. */
export function lineBeside(
  { rows, title }: PageParts,
  from: { id: string | null; caret: number },
  way: "up" | "down",
  canWrite: (id: string) => boolean,
): { id: string | null; caret: number } | null {
  const titled = title.isWritten ? title.name : null;
  const lines = [...rows.values()]
    .flatMap(({ id, name }) => (name && canWrite(id) ? [{ id, name }] : []))
    .toSorted((one, other) => topOf(one.name) - topOf(other.name));
  const all = [...(titled ? [{ id: null, name: titled }] : []), ...lines];
  const at = all.findIndex(({ id }) => id === from.id);
  const now = all[at];
  const next = all[at + (way === "up" ? -1 : 1)];
  if (!now || !next) return null;
  const caret = boxAt(now.name, from.caret);
  const words = now.name.getBoundingClientRect();
  const more = way === "up" ? caret.top - words.top : words.bottom - caret.bottom;
  if (more >= caret.height / 2) return null;
  const { top, bottom } = next.name.getBoundingClientRect();
  const place = placeIn(next.name, caret.left, way === "up" ? bottom - 1 : top + 1);
  return { id: next.id, caret: place };
}

function topOf(name: HTMLElement): number {
  return name.getBoundingClientRect().top;
}
