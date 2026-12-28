import { defaultPaint, type PaintValue } from "@foyer/shared";
import {
  type ReactNode,
  type Ref,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type HostInstance, StyleSheet, View, type ViewStyle } from "react-native";
import { type Hue, pigmentOf } from "./colours";
import { useDesign } from "./design";
import { FadedEdge } from "./faded-edge";
import { useFrameLater } from "./frame-later";
import { Motion } from "./motion";
import { track } from "./moved-look";
import { elementOf } from "./moved-view";
import { usePaintMix } from "./paint";
import { strongestUnderWords } from "./paint-under-words";
import { PaintedView } from "./painted-view";
import { Revealed } from "./revealed";
import { paintRunIn, paintShows, RunningPaint } from "./running-paint";
import { paces, watercolour } from "./tokens";
import { unevenSides } from "./trim";
import { clipped } from "./views";

/** What a habit's paint follows on a day it's done: its number, how far its paint reaches with that,
 *  from 0 to 1, and whether that's further than a day or a week before. */
export type PaintedCount = { number: number; reach: number; reachesFurther: boolean };

const { row, count: behindCount, startsFrom, startsAt, strength, mixed, wash } = watercolour.habit;

const flowsOut = { shown: track(startsFrom, 1), opacity: track(startsAt, 1) };

/** The watercolour of a habit's row, under what's on it, while it has a `count`: a `band` from its
 *  right, and as the habit gets done, unless it's `still`, paint that runs over all of it and fades
 *  again. It `fades` towards the sides where the page goes on past the row. */
export function HabitRowPaint({
  id,
  hue,
  count,
  band = true,
  still = false,
  fades = false,
}: {
  id: string;
  hue: Hue;
  count: PaintedCount | null;
  band?: boolean;
  still?: boolean;
  fades?: boolean;
}) {
  const { colours, grow } = useDesign();
  const { place, room, measure } = useRoom();
  const reach = band && count ? count.reach : null;
  const widest = Math.max(0, room.width - grow(row.least + row.leaves));
  const wide = grow(row.least) + widest * (reach ?? 0);
  return (
    <Place ref={place} onLayout={measure}>
      <Band id={id} hue={hue} reach={reach} from="right" wide={wide} tall={room.height} />
      {still ? null : <Wash id={id} hue={hue} count={count} room={room} fades={fades} />}
      {fades && count ? (
        <FadedEdge side="right" colour={colours.paper} width={grow(row.fades)} />
      ) : null}
    </Place>
  );
}

/** The watercolour behind the large number on a habit's page, from its left. The higher its `reach`,
 *  from 0 to 1, the further it goes, and there's none while that's null. */
export function HabitCountPaint({
  id,
  hue,
  reach,
}: {
  id: string;
  hue: Hue;
  reach: number | null;
}) {
  const { place, room, measure } = useRoom();
  const wide = room.width * (behindCount.least + (1 - behindCount.least) * (reach ?? 0));
  return (
    <Place ref={place} onLayout={measure}>
      <Band id={id} hue={hue} reach={reach} from="left" wide={wide} tall={room.height} />
    </Place>
  );
}

function Band({
  id,
  hue,
  reach,
  from,
  wide: exactlyWide,
  tall,
}: {
  id: string;
  hue: Hue;
  reach: number | null;
  from: "left" | "right";
  wide: number;
  tall: number;
}) {
  const { dark } = useDesign();
  const mix = usePaintMix();
  const strongest = useStrongest(hue);
  const isThere = reach !== null;
  const arrived = useRef<Motion>(null);
  arrived.current ??= new Motion(isThere ? 1 : 0);
  useLayoutEffect(() => {
    if (isThere) arrived.current?.to(1, paces.habitPaint);
    else arrived.current?.set(0);
  }, [isThere]);

  const wide = Math.round(exactlyWide);
  const ownMix = useMemo(() => {
    const strong = strength.least + (strength.most - strength.least) * (reach ?? 0);
    return mix && mixedAs(mix, mixed, { strong, strongest });
  }, [mix, reach, strongest]);
  const trim = useMemo(
    () => ({ sides: unevenSides(id, { across: tall, long: wide }) }),
    [id, tall, wide],
  );
  if (!ownMix || !isThere || wide === 0 || tall === 0) return null;
  return (
    <Revealed
      motion={arrived.current}
      from={from}
      {...flowsOut}
      width={wide}
      style={[styles.laid, from === "right" ? styles.right : styles.left]}
    >
      <PaintedView
        painting={{ seed: id, colour: pigmentOf(hue), dark, look: "wash" }}
        mix={ownMix}
        trim={trim}
        style={withDeepestAt(from, wide, tall)}
      />
    </Revealed>
  );
}

function Wash({
  id,
  hue,
  count,
  room: { width, height },
  fades,
}: {
  id: string;
  hue: Hue;
  count: PaintedCount | null;
  room: { width: number; height: number };
  fades: boolean;
}) {
  const { colours, dark, grow } = useDesign();
  const mix = usePaintMix();
  const strongest = useStrongest(hue);
  const isDone = count !== null;
  const [wasDone, setWasDone] = useState(isDone);
  const [ticked, setTicked] = useState<PaintedCount | null>(null);
  if (wasDone !== isDone) {
    setWasDone(isDone);
    setTicked(count);
  }
  const wet = useFrameLater(ticked);
  const running = useRef<RunningPaint>(null);
  running.current ??= new RunningPaint();
  const { motion } = running.current;
  useLayoutEffect(() => {
    if (!wet) return;
    const pace = wet.reachesFurther ? paces.habitWashFurther : paces.habitWash;
    running.current?.run(pace, () => setTicked(null));
    return () => running.current?.stop();
  }, [wet]);

  const strong = wet?.reachesFurther ? wash.strength.further : wash.strength.usual;
  const ownMix = useMemo(
    () => mix && mixedAs(mix, wash.mixed, { strong, strongest }),
    [mix, strong, strongest],
  );
  const above = wash.above * height;
  const place = { left: 0, top: -above, width, height: wash.tall * height };
  return (
    <Revealed
      motion={motion}
      from="right"
      shown={paintRunIn}
      opacity={paintShows}
      width={width}
      style={[styles.laid, styles.left]}
    >
      {wet && ownMix && height > 0 ? (
        <>
          <PaintedView
            painting={{ seed: `${id}${wet.number}`, colour: pigmentOf(hue), dark, look: "wash" }}
            mix={ownMix}
            only={above + height}
            trim={washTrim}
            style={[styles.laid, place]}
          />
          {fades ? (
            <View style={[styles.laid, { width, height }]}>
              <FadedEdge colour={colours.paper} width={grow(row.fades)} />
            </View>
          ) : null}
        </>
      ) : null}
    </Revealed>
  );
}

function Place({
  ref,
  onLayout,
  children,
}: {
  ref: Ref<HostInstance>;
  onLayout: () => void;
  children: ReactNode;
}) {
  return (
    <View ref={ref} aria-hidden onLayout={onLayout} style={[styles.place, clipped]}>
      {children}
    </View>
  );
}

function useRoom() {
  const place = useRef<HostInstance>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const measure = useCallback(() => {
    if (!place.current) return;
    const { offsetWidth: width, offsetHeight: height } = elementOf(place.current);
    setRoom((last) => (last.width === width && last.height === height ? last : { width, height }));
  }, []);
  useLayoutEffect(measure, [measure]);
  return { place, room, measure };
}

function useStrongest(hue: Hue): number {
  const { colours, dark } = useDesign();
  return useMemo(() => strongestUnderWords(hue, { colours, dark }), [hue, colours, dark]);
}

function mixedAs(
  mix: PaintValue,
  own: Partial<PaintValue>,
  { strong, strongest }: { strong: number; strongest: number },
): PaintValue {
  const strength = Math.min(strongest, (strong * mix.strength) / defaultPaint.strength);
  return { ...mix, ...own, strength };
}

function withDeepestAt(side: "left" | "right", wide: number, tall: number): ViewStyle {
  return {
    position: "absolute",
    left: (wide - tall) / 2,
    top: (tall - wide) / 2,
    width: tall,
    height: wide,
    transform: [{ rotate: side === "right" ? "90deg" : "-90deg" }],
  };
}

const inPainting = (shareOfRow: number) => (wash.above + shareOfRow) / wash.tall;
const { top, bottom } = wash.fades;

const washTrim = {
  shows: { at: [0, top, 1 - bottom, 1].map(inPainting), is: [0, 1, 1, 0] },
};

const styles = StyleSheet.create({
  place: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, pointerEvents: "none" },
  laid: { position: "absolute", top: 0, bottom: 0 },
  right: { left: "auto", right: 0 },
  left: { left: 0 },
});
