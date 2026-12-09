import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import type { HouseholdSync } from "../sync/household-sync";
import type { ShownInk } from "./ink-from";

/** The web app has no Apple Pencil, so there is no view over the page to write with. */
export function PagePencil(_: {
  pageId: string;
  strokes: readonly Stroke[];
  inkFrom?: readonly ShownInk[];
  sync: HouseholdSync;
  onErasing: (strokeIds: ReadonlySet<string>) => void;
}) {
  return null;
}

/** Whether the Apple Pencil writes on this device's pages: the web app has none. */
export const pencilWrites = false;

/** The web app has no Apple Pencil, so there are no tools for it. */
export function InkBar(_: { onChosen?: () => void }) {
  return null;
}

/** The web app has no Apple Pencil, so there are no tools for it in a page's bar. */
export function PencilMenu(_: { open: boolean; onToggle: () => void }) {
  return null;
}
