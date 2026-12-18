import type { BudgetKindName } from "@foyer/shared";
import {
  createContext,
  type ReactNode,
  use,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { StyleSheet, View } from "react-native";
import { CaptureButton } from "../design/buttons";
import { useLayout } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { useInFront } from "./in-front";
import { usePaletteHeight } from "./palette-height";

/** Where the capture starts: in a space, the Inbox when there's none, and dated a day, or not. In
 *  the Budget space, it can start on a kind of budget item, to land right after the line `after`
 *  of its section, as Item here offers on a line. */
export type CaptureStart = {
  spaceId?: string;
  date?: string;
  budget?: { kind: BudgetKindName; after: string };
};

/** The capture, which the frame opens and closes, where its button is: in the frame's corner,
 *  unless the view in front puts it at the foot of its list, or puts a button of its own there,
 *  and where it starts, which the view in front says. */
export type CapturePlace = {
  shown: boolean;
  toggle: () => void;
  /** Opens the capture from `start`, rather than where the view in front starts it, until it
   *  closes. */
  openFrom: (start: CaptureStart) => void;
  /** Takes the capture button out of the corner while a view holds it elsewhere, or holds the
   *  corner for a button of its own, until the returned function lets it go. */
  holdCorner: () => () => void;
  /** Starts the capture from `start` until the returned function lets it go. */
  startFrom: (start: CaptureStart) => () => void;
};

export const CapturePlaceContext = createContext<CapturePlace | null>(null);

/** Where the capture starts, as the view in front last said, which `useCaptureStart` follows. A
 *  view saying it never renders the frame, so turning the Calendar's day renders only the day. */
export type CaptureStarts = {
  now: () => CaptureStart;
  subscribe: (listener: () => void) => () => void;
};

/** Whether a view in front holds the capture button out of the frame's corner, which
 *  `useCornerHeld` follows. A view holding it never renders the frame, nor the views in it. */
export type CornerHolds = {
  held: () => boolean;
  subscribe: (listener: () => void) => () => void;
};

/** The frame's capture, opened with `shown`, whether a view in front holds its button out of the
 *  corner, and where the view in front starts it: the Inbox, with no date, unless it says. */
export function useCapturePlace(): CapturePlace & {
  corner: CornerHolds;
  starts: CaptureStarts;
  /** Where the capture was opened from, when it was opened with `openFrom`. */
  openedFrom: CaptureStart | null;
} {
  const [opened, setOpened] = useState<{ from: CaptureStart | null } | null>(null);
  const [{ corner, holdCorner }] = useState(cornerHoldsOfViews);
  const [{ starts, startFrom }] = useState(startsOfViews);
  return {
    shown: opened !== null,
    toggle: () => setOpened((was) => (was ? null : { from: null })),
    openFrom: (from) => setOpened({ from }),
    openedFrom: opened?.from ?? null,
    holdCorner,
    startFrom,
    corner,
    starts,
  };
}

/** Where the capture starts now, following what the view in front says. */
export function useCaptureStart(starts: CaptureStarts): CaptureStart {
  return useSyncExternalStore(starts.subscribe, starts.now, starts.now);
}

/** Whether a view in front holds the capture button out of the frame's corner now. */
export function useCornerHeld(corner: CornerHolds): boolean {
  return useSyncExternalStore(corner.subscribe, corner.held, corner.held);
}

function cornerHoldsOfViews() {
  let holders = 0;
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of listeners) listener();
  };
  const corner: CornerHolds = {
    held: () => holders > 0,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const holdCorner = () => {
    holders += 1;
    if (holders === 1) tell();
    let holding = true;
    return () => {
      if (!holding) return;
      holding = false;
      holders -= 1;
      if (holders === 0) tell();
    };
  };
  return { corner, holdCorner };
}

const fromInbox: CaptureStart = {};

function startsOfViews() {
  let start = fromInbox;
  const listeners = new Set<() => void>();
  const startAt = (next: CaptureStart) => {
    start = next;
    for (const listener of listeners) listener();
  };
  const starts: CaptureStarts = {
    now: () => start,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const startFrom = (from: CaptureStart) => {
    startAt(from);
    return () => {
      if (start === from) startAt(fromInbox);
    };
  };
  return { starts, startFrom };
}

/** Where the capture button's corner lies, in from the right and the foot of the view that fills
 *  the frame, above iPadOS's palette of the Pencil's tools while that lies at the foot. */
export function useCaptureCorner(): { right: number; bottom: number } {
  const { device } = useLayout();
  const palette = usePaletteHeight();
  const corner = sizes.captureCorner[device];
  return { right: corner.right, bottom: Math.max(corner.bottom, palette + spacing.small) };
}

/** The capture button, in the corner of the frame. */
export function CaptureInCorner({ capture }: { capture: CapturePlace }) {
  return <CaptureButton label="Capture" expanded={capture.shown} onPress={capture.toggle} />;
}

function useHoldCorner(holding: boolean): boolean {
  const capture = use(CapturePlaceContext);
  const inFront = useInFront();
  const held = capture !== null && inFront && holding;
  const hold = capture?.holdCorner;
  useLayoutEffect(() => (held && hold ? hold() : undefined), [held, hold]);
  return held;
}

/** The capture button at the foot of a view's list, on a wide screen, `inset` points in from the
 *  list's right edge and its foot, in place of the frame's corner while the view is in front. On a
 *  phone, it stays in the corner. */
export function CaptureAtFoot({ inset }: { inset: number }) {
  const capture = use(CapturePlaceContext);
  const { wide } = useLayout();
  const palette = usePaletteHeight();
  const holding = useHoldCorner(wide);
  if (!holding || !capture) return null;
  const bottom = Math.max(inset, palette + spacing.small);
  return (
    <View style={[styles.placed, { right: inset, bottom }]}>
      <CaptureButton label="Capture" expanded={capture.shown} onPress={capture.toggle} />
    </View>
  );
}

/** Takes the capture button out of the corner while the view in front has it step `aside`, such as
 *  while the Calendar's papers fan out across a phone's foot. */
export function CaptureAside({ aside }: { aside: boolean }) {
  useHoldCorner(aside);
  return null;
}

/** Starts the capture in the space `spaceId`, or dated `date`, while the view that says so is in
 *  front, such as a space's view in its space or the Calendar on a day. Without either, it starts
 *  in the Inbox with no date. */
export function CaptureFrom({ spaceId, date }: CaptureStart) {
  const capture = use(CapturePlaceContext);
  const inFront = useInFront();
  const startFrom = capture?.startFrom;
  useLayoutEffect(
    () => (inFront && startFrom ? startFrom({ spaceId, date }) : undefined),
    [inFront, startFrom, spaceId, date],
  );
  return null;
}

/** A view's own button, `children`, where the capture button sits in the corner, in its place
 *  while the view is in front, such as a notebook's New note. It lies in the corner of the view
 *  that holds it, which fills the frame. */
export function InCaptureCorner({ children }: { children: ReactNode }) {
  const corner = useCaptureCorner();
  const holding = useHoldCorner(true);
  if (!holding) return null;
  return <View style={[styles.placed, corner]}>{children}</View>;
}

const styles = StyleSheet.create({
  placed: { position: "absolute" },
});
