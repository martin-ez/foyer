import { use, useLayoutEffect, useRef } from "react";
import type { HostInstance } from "react-native";
import { elementOf } from "../design/moved-view";
import { keepStill } from "../design/still-screen";
import type { Turning } from "../design/turning";
import { PagePartsContext } from "./parts";

/** How far down the page each sheet opens, in points, by its id. */
export type OpensAt = (id: string) => number;

/** The views of sheets that each keep a place of their own down the page they share. */
export type SheetsApart = {
  /** What's on each sheet drawn, by its id. */
  readonly sheets: Map<string, HTMLElement>;
  /** A ref for what stays over the sheets while they turn. */
  over: (view: HostInstance | null) => void;
};

const roundedBy = 1;

/** Has the page open each sheet where `opensAt` says, however far down the one before it was: the
 *  next one comes in as it will lie, while the paint and what's over the sheets go up or down to
 *  where they'll be. Null for sheets that all lie as far down as the page is. */
export function useSheetsApart(
  { view, shift, isOnWay }: Turning,
  { at, ids, opensAt }: { at: string; ids: readonly string[]; opensAt: OpensAt | undefined },
): SheetsApart | null {
  const parts = use(PagePartsContext);
  const over = useRef<HTMLElement | null>(null);
  const apart = useRef<SheetsApart>(null);
  apart.current ??= {
    sheets: new Map(),
    over: (shown) => {
      over.current = shown && elementOf(shown);
    },
  };
  const { sheets } = apart.current;
  const latest = useRef({ at, ids, opensAt });
  latest.current = { at, ids, opensAt };
  const lying = useRef<{ tops: Map<string, number>; stop: () => void } | null>(null);
  const isApart = opensAt !== undefined;

  useLayoutEffect(() => {
    if (!isApart) return;
    const topOf = (id: string, sheet: HTMLElement): number => {
      const { scroll } = parts;
      const { opensAt } = latest.current;
      if (!scroll || !view.current || !opensAt) return 0;
      const around = scroll.scrollHeight - elementOf(view.current).offsetHeight;
      const most = around + sheet.offsetHeight - scroll.clientHeight - roundedBy;
      return Math.max(0, Math.min(most, Math.round(opensAt(id))));
    };
    const lie = () => {
      const { at, ids } = latest.current;
      const here = parts.scroll?.scrollTop ?? 0;
      const tops = new Map<string, number>();
      const moved: HTMLElement[] = [];
      const [before = 0, after = 0] = [-1, 1].map((by) => {
        const id = ids[ids.indexOf(at) + by];
        const sheet = id === undefined ? undefined : sheets.get(id);
        if (id === undefined || !sheet) return 0;
        const top = topOf(id, sheet);
        tops.set(id, top);
        moved.push(sheet);
        sheet.style.transform = `translate(0px, ${here - top}px)`;
        return here - top;
      });
      const look = { translateY: { at: [-1, 0, 1], is: [after, 0, before] } };
      const stops = [parts.paint, over.current].map(
        (each) => each && shift.motion.bind(each, look),
      );
      const stop = () => {
        for (const sheet of moved) sheet.style.transform = "";
        for (const each of stops) each?.();
      };
      lying.current = { tops, stop };
    };
    const look = () => {
      lying.current?.stop();
      lying.current = null;
      if (isOnWay.get()) lie();
    };
    const stop = isOnWay.follow(look);
    return () => {
      stop();
      lying.current?.stop();
      lying.current = null;
    };
  }, [isApart, parts, sheets, view, shift.motion, isOnWay]);

  const wasAt = useRef<string | null>(null);
  useLayoutEffect(() => {
    const { scroll } = parts;
    const { opensAt } = latest.current;
    const isFirst = wasAt.current === null;
    wasAt.current = at;
    if (!opensAt || !scroll) return;
    const known = lying.current?.tops.get(at);
    lying.current?.stop();
    lying.current = null;
    const top = known ?? Math.max(0, Math.round(opensAt(at)));
    if (isFirst && top === 0) return;
    keepStill(scroll);
    scroll.scrollTop = top;
  }, [at, parts]);
  return isApart ? apart.current : null;
}
