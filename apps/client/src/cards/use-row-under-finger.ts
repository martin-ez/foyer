import { useEffect, useRef, useState } from "react";
import { Dimensions } from "react-native";
import { feel } from "../design/motion";
import type { PaperDrag } from "../design/paper-drag";
import { cards, paces } from "../design/tokens";
import type { Finger } from "../design/touches";
import type { HeldRow } from "../shell/cards-handle";
import { cardUnder, edgeSpeed, nearestCard, type OverlappingRow } from "./row-under-finger";

const pointAfterPoints = 8;

type Edge = {
  heldAtX: number;
  x: number;
  lastMoveTouchTime: number;
  lastMoveFrameTime: number;
  lastFrameTime: number;
  frameRequest: number | null;
};

function carryNearTheEdge(edge: Edge, carry: (points: number, time: number) => void): () => void {
  const tick = (now: number) => {
    const speed = edgeSpeed(edge.x, edge.heldAtX, Dimensions.get("window").width, cards.edge);
    if (speed !== 0)
      carry(
        (speed * (now - edge.lastFrameTime)) / 1000,
        edge.lastMoveTouchTime + now - edge.lastMoveFrameTime,
      );
    edge.lastFrameTime = now;
    edge.frameRequest = requestAnimationFrame(tick);
  };
  edge.frameRequest = requestAnimationFrame(tick);
  return () => {
    if (edge.frameRequest !== null) cancelAnimationFrame(edge.frameRequest);
    edge.frameRequest = null;
  };
}

function edgeOf(finger: Finger, time: number): Edge {
  const now = performance.now();
  const x = finger.x + finger.dx;
  return {
    heldAtX: x,
    x,
    lastMoveTouchTime: time,
    lastMoveFrameTime: now,
    lastFrameTime: now,
    frameRequest: null,
  };
}

/** On a phone, slides the row of cards that `drag` lays, `step` points a card, under a finger
 *  holding it for `heldRow`, carried on near the screen's edge. Let go on another card than
 *  `from`'s, lifts the card in the middle, which it gives, and `open`s it once lifted. */
export function useSlideUnderFinger({
  heldRow,
  drag,
  step,
  count,
  from,
  bring,
  open,
}: {
  heldRow: HeldRow | null;
  drag: PaperDrag;
  step: number;
  count: number;
  from: number;
  bring: (index: number) => void;
  open: (index: number) => void;
}): number | null {
  const [lifted, setLifted] = useState<number | null>(null);
  const latest = useRef({ count, from, bring, open });
  latest.current = { count, from, bring, open };
  const opening = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (opening.current) clearTimeout(opening.current);
    },
    [],
  );

  useEffect(
    function slideUnderTheFinger() {
      if (!heldRow) return;
      let held: { edge: Edge; carried: number; nearest: number; stop: () => void } | null = null;
      const lay = (time: number) => {
        if (!held) return;
        drag.follow(held.edge.x - held.edge.heldAtX + held.carried, time);
        const nearest = nearestCard(drag.heldAt ?? 0, latest.current.count);
        if (nearest === held.nearest) return;
        held.nearest = nearest;
        feel("pass");
      };
      const letGoOfIt = () => {
        held?.stop();
        held = null;
      };
      return heldRow.take({
        grip: (finger, time) => {
          letGoOfIt();
          const at = drag.hold(-step, 0, time);
          const edge = edgeOf(finger, time);
          const gripping = {
            edge,
            carried: 0,
            nearest: nearestCard(at, latest.current.count),
            stop: () => {},
          };
          held = gripping;
          gripping.stop = carryNearTheEdge(edge, (points, now) => {
            const lies = drag.heldAt ?? 0;
            const last = latest.current.count - 1;
            if (points < 0 ? lies >= last : lies <= 0) return;
            gripping.carried += points;
            lay(now);
          });
        },
        slide: (finger, time) => {
          if (!held) return;
          held.edge.x = finger.x + finger.dx;
          held.edge.lastMoveTouchTime = time;
          held.edge.lastMoveFrameTime = performance.now();
          lay(time);
        },
        back: () => {
          letGoOfIt();
          latest.current.bring(latest.current.from);
        },
        letGo: () => {
          if (!held) return false;
          const chosen = nearestCard(drag.heldAt ?? 0, latest.current.count);
          letGoOfIt();
          latest.current.bring(chosen);
          if (chosen === latest.current.from) return false;
          setLifted(chosen);
          opening.current = setTimeout(() => latest.current.open(chosen), paces.touch.duration);
          return true;
        },
      });
    },
    [heldRow, drag, step],
  );
  return lifted;
}

/** On a wide screen, lifts the card a finger holding the row for `heldRow` points at, as `row`
 *  lies now, and scrolls a row that scrolls near the screen's edge. Let go on another card than
 *  `from`'s, `open`s it. Gives the card pointed at, or null while it's `from`'s. */
export function usePointUnderFinger({
  heldRow,
  row,
  scrollBy,
  from,
  open,
}: {
  heldRow: HeldRow | null;
  row: () => (Omit<OverlappingRow, "up"> & { scrolls: boolean }) | null;
  scrollBy: (points: number) => void;
  from: number;
  open: (index: number) => void;
}): number | null {
  const [pointed, setPointed] = useState<number | null>(null);
  const latest = useRef({ row, scrollBy, from, open });
  latest.current = { row, scrollBy, from, open };

  useEffect(
    function pointUnderTheFinger() {
      if (!heldRow) return;
      let held: { edge: Edge; moved: boolean; at: number; stop: () => void } | null = null;
      const point = () => {
        const lies = latest.current.row();
        if (!held?.moved || !lies) return;
        const under = cardUnder(held.edge.x, { ...lies, up: held.at }, pointAfterPoints);
        const at = under >= 0 ? under : held.at;
        if (at === held.at) return;
        held.at = at;
        setPointed(at === latest.current.from ? null : at);
        feel("pass");
      };
      const letGoOfIt = () => {
        held?.stop();
        held = null;
        setPointed(null);
      };
      return heldRow.take({
        grip: (finger, time) => {
          letGoOfIt();
          const edge = edgeOf(finger, time);
          const gripping = { edge, moved: false, at: latest.current.from, stop: () => {} };
          held = gripping;
          gripping.stop = carryNearTheEdge(edge, (points) => {
            if (!latest.current.row()?.scrolls) return;
            latest.current.scrollBy(points);
            point();
          });
        },
        slide: (finger) => {
          if (!held) return;
          held.edge.x = finger.x + finger.dx;
          if (Math.abs(held.edge.x - held.edge.heldAtX) > pointAfterPoints) held.moved = true;
          point();
        },
        back: letGoOfIt,
        letGo: () => {
          const chosen = held?.at ?? latest.current.from;
          held?.stop();
          held = null;
          if (chosen === latest.current.from) {
            setPointed(null);
            return false;
          }
          latest.current.open(chosen);
          return true;
        },
      });
    },
    [heldRow],
  );
  return pointed;
}
