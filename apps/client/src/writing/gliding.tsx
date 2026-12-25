import { Component, type ReactNode } from "react";
import { useDesign } from "../design/design";
import { moveOnce } from "../design/motion";
import { track } from "../design/moved-look";
import { movesAreInstant } from "../design/reduced-motion";
import { paces } from "../design/tokens";
import { useCovered } from "../frame/covered";
import type { PageParts } from "../frame/parts";
import { useStore } from "../frame/store";
import { useHousehold } from "../household/household-context";
import { useEditor } from "./editor-context";
import { keepInPlace, type LinePlace, placeOfLine } from "./line-in-place";
import type { Paper } from "./paper";

const rises = 6;

/** Rows that glide to their new places as others come, go or change places, while a new one fades
 *  in, unless it's the one being typed. The one being typed stays where it is on the screen when
 *  what changes above it isn't what the person does. */
export function Gliding({
  paper,
  rowIds,
  parts,
  children,
}: {
  paper: Paper;
  rowIds: readonly string[];
  parts: PageParts;
  children: ReactNode;
}) {
  const { on } = useEditor();
  const design = useDesign();
  const under = useCovered();
  const arrived = useStore(useHousehold().arrived);
  const putAwayAt = useStore(paper.putAwayAt);
  const typedHere = () => {
    const now = on.get();
    return now?.paper === paper && !now.isTitle ? placeOfLine(parts, now.id, design, under) : null;
  };
  return (
    <GlidingRows
      rowIds={rowIds}
      parts={parts}
      rowBeingTyped={() => on.get()?.id ?? null}
      typedHere={typedHere}
      changedByItself={`${arrived} ${putAwayAt}`}
    >
      {children}
    </GlidingRows>
  );
}

type GlidingProps = {
  rowIds: readonly string[];
  parts: PageParts;
  rowBeingTyped: () => string | null;
  typedHere: () => LinePlace | null;
  changedByItself: string;
  children: ReactNode;
};

type Before = { tops: Map<string, number> | null; stays: LinePlace | null };

class GlidingRows extends Component<GlidingProps> {
  override getSnapshotBeforeUpdate(before: GlidingProps): Before {
    const { rowIds, typedHere, changedByItself } = this.props;
    const same =
      rowIds.length === before.rowIds.length && rowIds.every((id, at) => id === before.rowIds[at]);
    return {
      tops: same || movesAreInstant() ? null : this.#tops(before.rowIds),
      stays: changedByItself === before.changedByItself ? null : typedHere(),
    };
  }

  override componentDidUpdate(before: GlidingProps, _: object, { tops, stays }: Before) {
    const { rowIds, parts, rowBeingTyped } = this.props;
    const now = tops && this.#tops(rowIds);
    const scrolled = stays ? keepInPlace(parts, stays) : 0;
    const box = parts.page?.getBoundingClientRect();
    if (!tops || tops.size === 0 || !now || !box) return;
    const typed = rowBeingTyped();
    const appended = rowIds
      .slice(0, before.rowIds.length)
      .every((id, at) => id === before.rowIds[at]);
    const added = rowIds.filter((id) => !tops.has(id));
    for (const [id, topBefore] of now) {
      const from = tops.get(id);
      const top = topBefore - scrolled;
      const element = parts.rows.get(id)?.row;
      const isNear =
        Math.min(top, from ?? top) < box.bottom && Math.max(top, from ?? top) > box.top - 80;
      if (!element || !isNear) continue;
      if (from === undefined) {
        const isMore = appended && added.length > fewRows;
        if (id === typed || isMore) continue;
        moveOnce(element, paces.newRow, { translateY: track(-rises, 0), opacity: track(0, 1) });
      } else if (Math.abs(from - top) > 1) {
        moveOnce(element, paces.row, { translateY: track(from - top, 0) });
      }
    }
  }

  override render() {
    return this.props.children;
  }

  #tops(ids: readonly string[]): Map<string, number> {
    const { rows } = this.props.parts;
    const tops = new Map<string, number>();
    for (const id of ids) {
      const element = rows.get(id)?.row;
      if (element) tops.set(id, element.getBoundingClientRect().top);
    }
    return tops;
  }
}

const fewRows = 12;
