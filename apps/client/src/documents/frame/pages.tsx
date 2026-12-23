import {
  memo,
  type ReactNode,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type HostInstance, StyleSheet, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { grain } from "../design/grain";
import { elementOf } from "../design/moved-view";
import { movesAreInstant } from "../design/reduced-motion";
import { clipped, inertWhen, unseen } from "../design/views";
import { FrameContext, PageTrailContext, useFrame } from "./frame-context";
import { emptyParts, type PageParts, PagePartsContext, rowOf } from "./parts";
import type { Place } from "./places";
import { linkStage, openingStage, type Stage } from "./stage";
import {
  backFrom,
  keyOf,
  lastOf,
  type Move,
  moveBetween,
  sheetOf,
  type Trail,
  upTo,
  withOpened,
} from "./trail";

/** Moves the page back with a finger. `pull` puts it `share` of the way off, and `letGo` lets it
 *  go the rest of the way, or come back. */
export type BackPull = { pull: (share: number) => void; letGo: (goes: boolean) => void };

/** What the frame asks of the pages: `pullBack` starts moving the page back with a finger, or gives
 *  null on a page with nothing above it. */
export type PagesHandle = { pullBack: () => BackPull | null };

type Drawn = { trail: Trail; other: Trail | null; prepared: Trail | null };

type Running = { stage: Stage; move: Move };

/** The pages on the way to the one someone is on, each kept as they left it, and the moves between
 *  them. A move changes course from wherever it is, and nothing waits for one. */
export function Pages({
  ref,
  children,
}: {
  ref: React.Ref<PagesHandle>;
  /** What stays above the pages as they move, such as the button that adds. */
  children: ReactNode;
}) {
  const frame = useFrame();
  const { places } = frame;
  const { colours } = useDesign();
  const [drawn, setDrawn] = useState<Drawn>(() => ({
    trail: places.place.get().trail,
    other: null,
    prepared: null,
  }));
  const cover = useRef<HostInstance>(null);
  const parts = useRef(new Map<string, PageParts>());
  const running = useRef<Running | null>(null);
  const pulling = useRef<{ share: number } | null>(null);
  const shown = useRef(drawn.trail);

  const partsOf = useCallback((key: string) => {
    const kept = parts.current.get(key) ?? emptyParts();
    parts.current.set(key, kept);
    return kept;
  }, []);

  const land = useCallback(() => {
    running.current?.stage.finish();
    running.current = null;
    setDrawn((before) => ({ ...before, other: null }));
  }, []);

  const change = useCallback(
    ({ trail, instant }: Place) => {
      const from = shown.current;
      if (keyOf(from) === keyOf(trail)) return;
      shown.current = trail;
      pulling.current = null;
      const move = moveBetween(from, trail);
      const now = running.current;
      if (now && move && !instant && sameMove(now.move, move)) {
        now.move = move;
        setDrawn((before) => ({ ...before, trail, other: from }));
        const { motion, coming, going } = now.stage;
        motion.to(move.up ? 0 : 1, move.up ? going : coming, land);
        return;
      }
      now?.stage.finish();
      running.current = null;
      const moves = move !== null && !instant && !movesAreInstant();
      setDrawn({ trail, other: moves ? from : null, prepared: null });
    },
    [land],
  );
  useLayoutEffect(() => {
    const look = () => change(places.place.get());
    look();
    return places.place.follow(look);
  }, [places, change]);

  const stageFor = useCallback(
    (move: Move): Stage | null => {
      if (!cover.current) return null;
      const { shallower, deeper, up } = move;
      const opened = deeper[shallower.length];
      const below = partsOf(sheetOf(shallower));
      const setting = {
        below,
        above: partsOf(sheetOf(deeper)),
        row: opened ? rowOf(below, opened.id, opened.row) : null,
        cover: elementOf(cover.current),
        edgeColour: colours.edge,
        up,
        far: deeper.length > shallower.length + 1,
      };
      return opened?.way === "link" ? linkStage(setting) : openingStage(setting);
    },
    [partsOf, colours],
  );

  useLayoutEffect(() => {
    const { trail, other } = drawn;
    if (!other || running.current) return;
    const pulled = pulling.current;
    const move = pulled ? moveBetween(trail, other) : moveBetween(other, trail);
    const stage = move && stageFor(move);
    if (!move || !stage) return;
    running.current = { stage, move };
    if (pulled) stage.motion.set(1 - pulled.share);
    else stage.motion.to(move.up ? 0 : 1, move.up ? stage.going : stage.coming, land);
  }, [drawn, stageFor, land]);

  const inFront = useRef(drawn.trail);
  useLayoutEffect(() => {
    const from = inFront.current;
    inFront.current = drawn.trail;
    if (keyOf(from) === keyOf(drawn.trail)) return;
    focusOnRowOfOrTitle(lastOf(from).id, partsOf(sheetOf(drawn.trail)));
  }, [drawn.trail, partsOf]);

  useImperativeHandle(
    ref,
    () => ({
      pullBack: () => {
        const from = shown.current;
        const to = backFrom(from);
        if (!to) return null;
        running.current?.stage.finish();
        running.current = null;
        const pull = { share: 0 };
        pulling.current = pull;
        setDrawn({ trail: from, other: to, prepared: null });
        return {
          pull: (share) => {
            if (pulling.current !== pull) return;
            pull.share = share;
            running.current?.stage.motion.set(1 - share);
          },
          letGo: (goes) => {
            if (pulling.current !== pull) return;
            pulling.current = null;
            if (goes) places.back();
            else if (running.current) {
              const { motion, coming } = running.current.stage;
              motion.to(1, coming, land);
            } else land();
          },
        };
      },
    }),
    [places, land],
  );

  const prepare = useCallback((id: string, way: "row" | "link") => {
    if (running.current) return;
    const prepared = withOpened(shown.current, { id, way });
    if (prepared.length <= shown.current.length) return;
    setDrawn((before) => ({ ...before, prepared }));
  }, []);
  const parentFrame = useMemo(() => ({ ...frame, prepare }), [frame, prepare]);

  const layers = new Map<string, Trail>();
  for (const trail of [drawn.trail, drawn.other, drawn.prepared]) {
    trail?.forEach((_, index) => {
      const page = upTo(trail, index);
      layers.set(sheetOf(page), page);
    });
  }
  useLayoutEffect(() => {
    for (const key of parts.current.keys()) if (!layers.has(key)) parts.current.delete(key);
  });
  const front = sheetOf(drawn.trail);
  const behind = drawn.other && sheetOf(drawn.other);
  return (
    <FrameContext value={parentFrame}>
      {[...layers].map(([key, trail]) => (
        <Layer
          key={key}
          trail={trail}
          front={key === front}
          seen={key === front || key === behind}
          parts={partsOf(key)}
        />
      ))}
      <View ref={cover} aria-hidden style={styles.cover} />
      {children}
    </FrameContext>
  );
}

const PageOf = memo(function PageOf({ id }: { id: string }) {
  const { library } = useFrame();
  return <library.Page id={id} />;
});

const Layer = memo(
  function Layer({
    trail,
    front,
    seen,
    parts,
  }: {
    trail: Trail;
    front: boolean;
    seen: boolean;
    parts: PageParts;
  }) {
    const styles = useStyles();
    const page = useCallback(
      (view: HostInstance | null) => {
        parts.page = view && elementOf(view);
      },
      [parts],
    );
    return (
      <View ref={page} {...inertWhen(!front)} style={[styles.page, !seen && unseen]}>
        <PagePartsContext value={parts}>
          <PageTrailContext value={trail}>
            <PageOf id={lastOf(trail).id} />
          </PageTrailContext>
        </PagePartsContext>
      </View>
    );
  },
  (before, after) =>
    JSON.stringify(before.trail) === JSON.stringify(after.trail) &&
    before.front === after.front &&
    before.seen === after.seen &&
    before.parts === after.parts,
);

function sameMove(one: Move, other: Move): boolean {
  return (
    keyOf(one.shallower) === keyOf(other.shallower) && keyOf(one.deeper) === keyOf(other.deeper)
  );
}

function focusOnRowOfOrTitle(left: string, { page, rows, heading }: PageParts) {
  if (page?.contains(document.activeElement)) return;
  const row = [...rows.values()].find(({ id }) => id === left);
  (row?.opens ?? heading)?.focus({ preventScroll: true });
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, pointerEvents: "none" },
});

const useStyles = stylesFrom(({ colours }) => ({
  page: { ...StyleSheet.absoluteFill, ...clipped, ...grain, backgroundColor: colours.paper },
}));
