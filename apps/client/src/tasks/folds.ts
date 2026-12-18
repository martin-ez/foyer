import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { keepFolded, readFolded } from "./folded-items";

let held: { memberId: string; folded: ReadonlySet<string> } | null = null;
const listeners = new Set<() => void>();

/** The ids of the items the member has folded the items under away in lists on this device, read
 *  from what the device kept the first time they're asked for. It's the same set until a fold
 *  changes it. */
export function foldedBy(memberId: string): ReadonlySet<string> {
  if (held?.memberId !== memberId) {
    held = { memberId, folded: new Set(idsIn(readFolded("items", memberId))) };
  }
  return held.folded;
}

/** Folds the items under an item away, or unfolds them if they're folded, and keeps which items
 *  are folded on this device: those of `items` that still have items under them. */
export function toggleFold(memberId: string, itemId: string, items: Iterable<Item>): void {
  const parents = new Set<string>();
  for (const { parentId } of items) if (parentId) parents.add(parentId);
  const folded = new Set([...foldedBy(memberId)].filter((id) => parents.has(id)));
  if (!folded.delete(itemId)) folded.add(itemId);
  keep(memberId, folded);
}

/** Unfolds an item and every item it's under, where they're folded, so that an item just put under
 *  it shows in lists, and keeps which items are folded on this device. */
export function unfold(memberId: string, itemId: string, items: ReadonlyMap<string, Item>): void {
  const was = foldedBy(memberId);
  const folded = new Set(was);
  const seen = new Set<string>();
  for (let id = itemId; id !== "" && !seen.has(id); id = items.get(id)?.parentId ?? "") {
    seen.add(id);
    folded.delete(id);
  }
  if (folded.size < was.size) keep(memberId, folded);
}

function keep(memberId: string, folded: ReadonlySet<string>): void {
  held = { memberId, folded };
  void keepFolded("items", memberId, [...folded]);
  for (const listener of listeners) listener();
}

/** Calls `listener` whenever a fold changes which items, headings or sections are folded, until the
 *  function it returns is called. */
export function onFoldsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The headings a member has folded in lists on a device, and those that folded themselves once
 *  all their tasks were done, each with the day its last task was ticked, so that each folds
 *  itself once for each time it's done. */
export type HeadingFolds = {
  readonly folded: ReadonlySet<string>;
  readonly themselves: ReadonlyMap<string, string>;
};

let headingsHeld: { memberId: string; folds: HeadingFolds } | null = null;

/** The headings the member has folded in lists on this device, read from what the device kept the
 *  first time they're asked for. It's the same until a fold changes it. */
export function headingFoldsOf(memberId: string): HeadingFolds {
  if (headingsHeld?.memberId !== memberId) {
    headingsHeld = { memberId, folds: headingFoldsIn(readFolded("headings", memberId)) };
  }
  return headingsHeld.folds;
}

/** Folds the headings `fold` and unfolds the headings `unfold`, notes those of `fold` that folded
 *  themselves in `themselves`, and keeps the member's heading folds on this device: of the
 *  `headings` still in lists, when it's given. */
export function foldHeadings(
  memberId: string,
  change: {
    fold?: readonly string[];
    unfold?: readonly string[];
    themselves?: ReadonlyMap<string, string>;
  },
  headings?: ReadonlySet<string>,
): void {
  const was = headingFoldsOf(memberId);
  const stays = (id: string) => headings?.has(id) ?? true;
  const folded = new Set([...was.folded].filter(stays));
  const themselves = new Map([...was.themselves].filter(([id]) => stays(id)));
  for (const id of change.unfold ?? []) folded.delete(id);
  for (const id of change.fold ?? []) folded.add(id);
  for (const [id, day] of change.themselves ?? []) themselves.set(id, day);
  const same =
    folded.size === was.folded.size &&
    [...folded].every((id) => was.folded.has(id)) &&
    themselves.size === was.themselves.size &&
    [...themselves].every(([id, day]) => was.themselves.get(id) === day);
  if (same) return;
  headingsHeld = { memberId, folds: { folded, themselves } };
  void keepFolded("headings", memberId, {
    folded: [...folded],
    themselves: Object.fromEntries(themselves),
  });
  for (const listener of listeners) listener();
}

function headingFoldsIn(kept: unknown): HeadingFolds {
  const { folded, themselves } = (typeof kept === "object" && kept !== null ? kept : {}) as {
    folded?: unknown;
    themselves?: unknown;
  };
  const days =
    typeof themselves === "object" && themselves !== null ? Object.entries(themselves) : [];
  return {
    folded: new Set(idsIn(folded)),
    themselves: new Map(
      days.flatMap(([id, day]): [string, string][] => (typeof day === "string" ? [[id, day]] : [])),
    ),
  };
}

function idsIn(kept: unknown): string[] {
  return Array.isArray(kept) ? kept.filter((id) => typeof id === "string") : [];
}

/** A section a space's list ends with: its notes, or its events. */
export type ListSection = "notes" | "events";

/** The name a space's section goes by among those a member opened. */
export function sectionKey(spaceId: string, section: ListSection): string {
  return `${spaceId}/${section}`;
}

let sectionsHeld: { memberId: string; open: ReadonlySet<string> } | null = null;

/** The sections at the end of spaces' lists that the member opened on this device, by
 *  `sectionKey`, read from what the device kept the first time they're asked for: every other one
 *  is folded. It's the same set until one opens or folds. */
export function openSectionsOf(memberId: string): ReadonlySet<string> {
  if (sectionsHeld?.memberId !== memberId) {
    sectionsHeld = { memberId, open: new Set(idsIn(readFolded("sections", memberId))) };
  }
  return sectionsHeld.open;
}

/** Opens a space's section, or folds it, and keeps which sections are open on this device. */
export function openSection(memberId: string, key: string, open: boolean): void {
  const was = openSectionsOf(memberId);
  if (was.has(key) === open) return;
  const now = new Set(was);
  if (open) now.add(key);
  else now.delete(key);
  sectionsHeld = { memberId, open: now };
  void keepFolded("sections", memberId, [...now]);
  for (const listener of listeners) listener();
}
