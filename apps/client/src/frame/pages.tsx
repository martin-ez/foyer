import {
  type ReactNode,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type HostInstance, StyleSheet, useWindowDimensions, View } from "react-native";
import { useDesign } from "../design/design";
import { focusOn, hasFocusIn } from "../design/focus";
import { elementOf } from "../design/moved-view";
import { movesAreInstant } from "../design/reduced-motion";
import { keepStill } from "../design/still-screen";
import { whenUntouched } from "../design/untouched";
import {
  type BesideStage,
  bandOn,
  besideStage,
  joinOf,
  type LeftRow,
  type MovingColumn,
} from "./beside-stage";
import { Blocks } from "./blocks";
import { type ColumnBox, fitOf, type WideLayout, wideLayout } from "./columns";
import { fingerHolds } from "./finger";
import { FrameContext, type FrameParts, useFrame } from "./frame-context";
import type { LeftJoin } from "./joins";
import { Layer, type LayerProps } from "./layer";
import { openingStage } from "./opening-stage";
import { ColumnsContext } from "./over-page";
import { CopyViews } from "./page-copies";
import { followDown, followPointers } from "./page-pointers";
import { emptyParts, type PageParts, rowOf } from "./parts";
import type { Place } from "./places";
import { linkStage, type Stage } from "./stage";
import {
  backFrom,
  companionOf,
  keyOf,
  lastOf,
  type Move,
  moveBetween,
  openedFrom,
  type Step,
  sheetOf,
  type Trail,
  upTo,
} from "./trail";

/** Moves the page back with a finger. `pull` puts it `share` of the way off, and `letGo` lets it
 *  go the rest of the way, or come back. */
export type BackPull = { pull: (share: number) => void; letGo: (goes: boolean) => void };

/** What the frame asks of the pages: `pullBack` starts moving the page back with a finger, or gives
 *  null on a page with nothing above it. */
export type PagesHandle = { pullBack: () => BackPull | null };

type Drawn = {
  trail: Trail;
  other: Trail | null;
  prepared: Trail | null;
  left?: readonly LeftOn[];
};

type LeftOn = LeftRow & { join: LeftJoin | null };

type Running = { stage: Stage; move: Move };

/** The pages on the way to the one someone is on, each kept as they left it, and the moves between
 *  them, which change course from wherever they are. The last one fills a phone's screen, and on a
 *  wide one as many as fit stand side by side, with the levels above them as blocks. */
export function Pages({
  ref,
  children,
}: {
  ref: React.Ref<PagesHandle>;
  /** What stays above the pages as they move, such as the button that adds. */
  children: ReactNode;
}) {
  const frame = useFrame();
  const { places, library } = frame;
  const { colours, grow, beside } = useDesign();
  const { width, height: windowHeight } = useWindowDimensions();
  const isWide = fitOf(width) > 1;
  const height = windowHeight - beside.top - beside.bottom;
  const [drawn, setDrawn] = useState<Drawn>(() => ({
    trail: places.place.get().trail,
    other: null,
    prepared: null,
  }));
  const columnsOf = useCallback(
    (trail: Trail) =>
      columnsIn(trail, library.besideOf, (each) =>
        wideLayout(each, width, beside, library.isWhole),
      ),
    [library, width, beside],
  );
  const cover = useRef<HostInstance>(null);
  const parts = useRef(new Map<string, PageParts>());
  const running = useRef<Running | null>(null);
  const runningBeside = useRef<BesideStage | null>(null);
  const pulling = useRef<{ share: number } | null>(null);
  const shown = useRef(drawn.trail);
  const boxes = useRef(new Map<string, ColumnBox>());

  const partsOf = useCallback((key: string) => {
    const kept = parts.current.get(key) ?? emptyParts();
    parts.current.set(key, kept);
    return kept;
  }, []);

  const land = useCallback(
    () => setDrawn((before) => (before.other ? { ...before, other: null } : before)),
    [],
  );

  const change = useCallback(
    ({ trail, instant }: Place) => {
      const from = shown.current;
      if (from === trail) return;
      shown.current = trail;
      if (keyOf(from) === keyOf(trail)) {
        setDrawn((before) => ({ ...before, trail }));
        return;
      }
      pulling.current = null;
      if (isWide) {
        runningBeside.current?.finish();
        runningBeside.current = null;
        const isSame = sheetOf(from) === sheetOf(trail) || from[0].id !== trail[0].id;
        const isWhole = [from, trail].some((each) => library.isWhole(lastOf(each).id));
        const moves = !instant && !isSame && !isWhole && !movesAreInstant();
        const left = moves ? rowsLeft(from, trail, partsOf) : [];
        setDrawn({ trail, other: moves ? from : null, prepared: null, left });
        return;
      }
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
    [land, isWide, partsOf, library],
  );
  useLayoutEffect(() => {
    const look = () => change(places.place.get());
    look();
    return places.place.follow(look);
  }, [places, change]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs when the window's width changes.
  useLayoutEffect(() => land, [width, land]);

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
    const { trail, other, left = [] } = drawn;
    if (!other) {
      const wasMoving = running.current || runningBeside.current;
      if (wasMoving && cover.current) keepStill(elementOf(cover.current));
      running.current?.stage.finish();
      running.current = null;
      runningBeside.current?.finish();
      runningBeside.current = null;
      return;
    }
    if (running.current || runningBeside.current) return;
    if (isWide) {
      const columns = movingColumns(columnsOf(other), columnsOf(trail), partsOf);
      const stage = besideStage({
        columns,
        leftRows: left,
        height,
        grow,
        aroundWords: (wide) => Math.max(0, (wide - beside.words) / 2),
      });
      runningBeside.current = stage;
      stage.motion.to(1, stage.pace, land);
      return;
    }
    const pulled = pulling.current;
    const move = pulled ? moveBetween(trail, other) : moveBetween(other, trail);
    if (move && cover.current) keepStill(elementOf(cover.current));
    const stage = move && stageFor(move);
    if (!move || !stage) return;
    running.current = { stage, move };
    if (pulled) stage.motion.set(1 - pulled.share);
    else stage.motion.to(move.up ? 0 : 1, move.up ? stage.going : stage.coming, land);
  }, [drawn, stageFor, land, isWide, height, grow, beside, columnsOf, partsOf]);

  const inFront = useRef(drawn.trail);
  useLayoutEffect(() => {
    const from = inFront.current;
    inFront.current = drawn.trail;
    if (keyOf(from) === keyOf(drawn.trail)) return;
    const isOnPage = pagesOf(drawn.trail).some(
      (page) => places.isShown(lastOf(page).id) && hasFocusIn(partsOf(sheetOf(page)).page),
    );
    if (!isOnPage) focusOnRowOfOrTitle(lastOf(from).id, partsOf(sheetOf(drawn.trail)));
  }, [drawn.trail, partsOf, places]);

  useImperativeHandle(
    ref,
    () => ({
      pullBack: () => {
        const from = shown.current;
        const to = backFrom(from);
        if (!to || isWide) return null;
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
    [places, land, isWide],
  );

  const isDown = useRef(false);
  useEffect(
    () =>
      followDown((down) => {
        isDown.current = down;
      }),
    [],
  );
  const prepare = useCallback<FrameParts["prepare"]>((id, way, from) => {
    if (!isDown.current || fingerHolds.get()) return;
    if (running.current || runningBeside.current) return;
    const at = shown.current.findIndex((step) => step.id === from);
    const index = at < 0 ? shown.current.length - 1 : at;
    const prepared = openedFrom(shown.current, index, { id, way });
    if (prepared.length <= index + 1 || prepared === shown.current) return;
    setDrawn((before) => ({ ...before, prepared }));
  }, []);
  useEffect(
    () =>
      fingerHolds.follow(() => {
        if (!fingerHolds.get()) return;
        setDrawn((before) => (before.prepared ? { ...before, prepared: null } : before));
      }),
    [],
  );
  const { prepared } = drawn;
  useLayoutEffect(() => {
    if (!prepared) return;
    let stay = () => {};
    const dropOnceStill = () => {
      stay();
      stay = whenUntouched(() => setDrawn((before) => ({ ...before, prepared: null })));
    };
    if (!isDown.current) dropOnceStill();
    const stop = followPointers({ moved: () => {}, ended: dropOnceStill });
    return () => {
      stop();
      stay();
    };
  }, [prepared]);
  const open = useCallback<FrameParts["open"]>(
    (id, way, row) => places.open(id, way, row),
    [places],
  );
  const parentFrame = useMemo(() => ({ ...frame, prepare, open }), [frame, prepare, open]);

  const layers = isWide ? columnLayers(drawn, boxes.current, columnsOf) : screenLayers(drawn);
  for (const key of layers.keys()) partsOf(key);
  const columns = new Map<string, ColumnBox>();
  for (const { trail, front, box } of layers.values()) {
    if (front && box) columns.set(lastOf(trail).id, box);
  }
  useLayoutEffect(() => {
    for (const key of parts.current.keys()) if (!layers.has(key)) parts.current.delete(key);
    boxes.current = new Map(
      [...layers].flatMap(([key, { box }]) => (box ? [[key, box] as const] : [])),
    );
  });
  return (
    <FrameContext value={parentFrame}>
      <ColumnsContext value={isWide ? columns : null}>
        {isWide ? (
          <Blocks
            trail={drawn.trail}
            layout={wideLayout(drawn.trail, width, beside, library.isWhole)}
          />
        ) : null}
        {[...parts.current].map(([key, partsOfPage]) => {
          const layer = layers.get(key);
          return layer ? (
            <Layer
              key={key}
              {...layer}
              parts={partsOfPage}
              left={(drawn.other && drawn.left?.find(({ on }) => on === partsOfPage)?.join) ?? null}
              height={height}
              prepare={prepare}
            />
          ) : null;
        })}
        <View ref={cover} aria-hidden style={styles.cover}>
          <CopyViews />
        </View>
        {children}
      </ColumnsContext>
    </FrameContext>
  );
}

type LayerOf = Omit<LayerProps, "parts" | "left" | "height" | "prepare">;

function screenLayers({ trail, other, prepared }: Drawn): Map<string, LayerOf> {
  const front = sheetOf(trail);
  const behind = other && sheetOf(other);
  const layers = new Map<string, LayerOf>();
  for (const page of [trail, other, prepared].flatMap((each) => (each ? pagesOf(each) : []))) {
    const key = sheetOf(page);
    const isFront = key === front;
    layers.set(key, {
      trail: page,
      front: isFront,
      seen: isFront || key === behind,
      box: null,
      above: 0,
      opened: null,
    });
  }
  return layers;
}

type ColumnOf = { page: Trail; index: number; box: ColumnBox | null; opened: Step | null };

type Columns = ReadonlyMap<string, ColumnOf>;

function columnsIn(
  trail: Trail,
  besideOf: (id: string) => string | null,
  layoutOf: (trail: Trail) => WideLayout,
): Columns {
  const companion = companionOf(trail, besideOf);
  const { columns, first } = layoutOf([...trail, ...companion]);
  return new Map(
    [...pagesOf(trail), ...companion.map((step): Trail => [step])].map((page, index) => {
      const box = columns[index - first] ?? null;
      return [sheetOf(page), { page, index, box, opened: trail[index + 1] ?? null }];
    }),
  );
}

function columnLayers(
  { trail, other, prepared }: Drawn,
  lastBoxes: ReadonlyMap<string, ColumnBox>,
  columnsOf: (trail: Trail) => Columns,
): Map<string, LayerOf> {
  const none: Columns = new Map();
  const now = columnsOf(trail);
  const was = other ? columnsOf(other) : none;
  const next = prepared ? columnsOf(prepared) : none;
  const [first] = [...now.values()].flatMap(({ box }) => (box ? [box] : []));
  const layers = new Map<string, LayerOf>();
  for (const key of new Set([...now.keys(), ...was.keys(), ...next.keys()])) {
    const [isNow, wasOne, isNext] = [now.get(key), was.get(key), next.get(key)];
    const { page, index } = (isNow ?? wasOne ?? isNext) as ColumnOf;
    const inSight = isNow?.box ? isNow : wasOne?.box ? wasOne : null;
    const front = isNow?.box != null;
    layers.set(key, {
      trail: page,
      front,
      seen: inSight !== null,
      box: inSight?.box ?? lastBoxes.get(key) ?? isNext?.box ?? first ?? null,
      above: isNow && !front ? 0 : 20 - index * 2 + (front ? 0 : 1),
      opened: inSight?.opened ?? null,
    });
  }
  return layers;
}

function pagesOf(trail: Trail): Trail[] {
  return trail.map((_, index) => upTo(trail, index));
}

function movingColumns(
  before: Columns,
  after: Columns,
  partsOf: (key: string) => PageParts,
): MovingColumn[] {
  const gone = [...before].filter(([key]) => !after.has(key));
  return [...after, ...gone].flatMap(([key, { page }]): MovingColumn[] => {
    const was = before.get(key)?.box ?? null;
    const now = after.get(key)?.box ?? null;
    if (!was && !now) return [];
    const isLinked = lastOf(page).way === "link";
    const change = now
      ? was
        ? "stays"
        : before.has(key)
          ? "unfolds"
          : "arrives"
      : after.has(key)
        ? "folds"
        : "leaves";
    return [{ parts: partsOf(key), change, was, now, isLinked }];
  });
}

function rowsLeft(from: Trail, to: Trail, partsOf: (key: string) => PageParts): LeftOn[] {
  return pagesOf(from).flatMap((page, index): LeftOn[] => {
    const step = from[index + 1];
    if (!step || step.id === to[index + 1]?.id) return [];
    const on = partsOf(sheetOf(page));
    const band = bandOn(on);
    if (!band) return [];
    const joined = joinOf(on);
    return [{ on, band, join: joined && { step, width: joined.offsetWidth } }];
  });
}

function sameMove(one: Move, other: Move): boolean {
  return (
    keyOf(one.shallower) === keyOf(other.shallower) && keyOf(one.deeper) === keyOf(other.deeper)
  );
}

function focusOnRowOfOrTitle(left: string, { page, rows, heading }: PageParts) {
  if (hasFocusIn(page)) return;
  const row = [...rows.values()].find(({ id }) => id === left);
  focusOn(row?.opens ?? heading);
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, pointerEvents: "none" },
});
