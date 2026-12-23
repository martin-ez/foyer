import { Component, type ReactNode } from "react";
import { Motion } from "../design/motion";
import { track } from "../design/moved-look";
import { movesAreInstant } from "../design/reduced-motion";
import { paces } from "../design/tokens";
import type { PageParts } from "../frame/parts";

type GlidingProps = {
  rowIds: readonly string[];
  parts: PageParts;
  rowBeingTyped: () => string | null;
  children: ReactNode;
};

const rises = 6;

/** Rows that glide to their new places as others come, go or change places, while a new one fades
 *  in, unless it's the one being typed. */
export class Gliding extends Component<GlidingProps> {
  override getSnapshotBeforeUpdate(before: GlidingProps): Map<string, number> | null {
    const { rowIds } = this.props;
    const same =
      rowIds.length === before.rowIds.length && rowIds.every((id, at) => id === before.rowIds[at]);
    return same || movesAreInstant() ? null : this.#tops(before.rowIds);
  }

  override componentDidUpdate(before: GlidingProps, _: object, tops: Map<string, number> | null) {
    if (!tops || tops.size === 0) return;
    const { rowIds, parts, rowBeingTyped } = this.props;
    const now = this.#tops(rowIds);
    const box = parts.page?.getBoundingClientRect();
    if (!box) return;
    const typed = rowBeingTyped();
    const appended = rowIds
      .slice(0, before.rowIds.length)
      .every((id, at) => id === before.rowIds[at]);
    const added = rowIds.filter((id) => !tops.has(id));
    for (const [id, top] of now) {
      const from = tops.get(id);
      const element = parts.rows.get(id)?.row;
      const isNear =
        Math.min(top, from ?? top) < box.bottom && Math.max(top, from ?? top) > box.top - 80;
      if (!element || !isNear) continue;
      if (from === undefined) {
        const isMore = appended && added.length > fewRows;
        if (id === typed || isMore) continue;
        run(element, paces.newRow, { translateY: track(-rises, 0), opacity: track(0, 1) });
      } else if (Math.abs(from - top) > 1) {
        run(element, paces.row, { translateY: track(from - top, 0) });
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

function run(
  element: HTMLElement,
  pace: (typeof paces)["row"],
  look: Parameters<Motion["bind"]>[1],
) {
  const motion = new Motion(0);
  const release = motion.bind(element, look);
  motion.to(1, pace, release);
}
