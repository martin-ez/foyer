import { Component, type ReactNode } from "react";
import { Motion } from "../design/motion";
import { track } from "../design/moved-look";
import { movesAreInstant } from "../design/reduced-motion";
import { paces } from "../design/tokens";
import type { PageParts } from "../frame/parts";

type GlidingProps = {
  /** The ids of the rows, in order. */
  order: readonly string[];
  /** The page the rows are on. */
  parts: PageParts;
  /** The row that's being typed, which is where it is at once. */
  still: () => string | null;
  children: ReactNode;
};

const rises = 6;

/** Rows that glide to their new places as others come, go or change places, while a new one fades
 *  in, unless it's the one being typed. */
export class Gliding extends Component<GlidingProps> {
  override getSnapshotBeforeUpdate(before: GlidingProps): Map<string, number> | null {
    const { order } = this.props;
    const same =
      order.length === before.order.length && order.every((id, at) => id === before.order[at]);
    return same || movesAreInstant() ? null : this.#tops(before.order);
  }

  override componentDidUpdate(before: GlidingProps, _: object, tops: Map<string, number> | null) {
    if (!tops || tops.size === 0) return;
    const { order, parts, still } = this.props;
    const now = this.#tops(order);
    const box = parts.page?.getBoundingClientRect();
    if (!box) return;
    const typed = still();
    const appended = order.slice(0, before.order.length).every((id, at) => id === before.order[at]);
    const added = order.filter((id) => !tops.has(id));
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
