import { defaultPaint, type PaintValue } from "@foyer/shared";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type HostInstance, StyleSheet, View, type ViewStyle } from "react-native";
import { type Hue, pigmentOf } from "./colours";
import { useDesign } from "./design";
import { FadedEdge } from "./faded-edge";
import { Motion } from "./motion";
import { track } from "./moved-look";
import { elementOf, MovedView } from "./moved-view";
import { usePaintMix } from "./paint";
import { PaintedView } from "./painted-view";
import { paces, watercolour } from "./tokens";
import { unevenSides } from "./uneven-sides";
import { clipped } from "./views";

const { row, count, uneven, startsAside, startsAt, strength, mixed } = watercolour.habit;

/** The watercolour of a habit once it's ticked, as tall as the view it's in, whose shapes its `id`
 *  decides. It comes in from the right of a `row`, whose end `fades` where the page goes on past it,
 *  and from the left behind the `count` on its page. The higher its `reach`, from 0 to 1, the
 *  further it goes. There's none while that's null. */
export function HabitPaint({
  id,
  hue,
  reach,
  on,
  fades = false,
}: {
  id: string;
  hue: Hue;
  reach: number | null;
  on: "row" | "count";
  fades?: boolean;
}) {
  const { colours, dark, grow } = useDesign();
  const mix = usePaintMix();
  const place = useRef<HostInstance>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const measure = useCallback(() => {
    if (!place.current) return;
    const { offsetWidth: width, offsetHeight: height } = elementOf(place.current);
    setRoom((last) => (last.width === width && last.height === height ? last : { width, height }));
  }, []);
  useLayoutEffect(measure, [measure]);

  const isThere = reach !== null;
  const arrived = useRef<Motion>(null);
  arrived.current ??= new Motion(isThere ? 1 : 0);
  useLayoutEffect(() => {
    if (isThere) arrived.current?.to(1, paces.habitPaint);
    else arrived.current?.set(0);
  }, [isThere]);

  const ownMix = useMemo(() => (mix && isThere ? mixAt(mix, reach) : null), [mix, isThere, reach]);
  const cut = useMemo(() => unevenSides(id, grow(uneven)), [id, grow]);
  const painting = { seed: id, colour: pigmentOf(hue), dark, look: "wash" } as const;
  const wide = isThere ? Math.round(widthAt(on, reach, room.width, grow)) : 0;
  const aside = (on === "row" ? startsAside : -startsAside) * wide;
  return (
    <View ref={place} aria-hidden onLayout={measure} style={[styles.place, clipped]}>
      {ownMix && wide > 0 ? (
        <MovedView
          motion={arrived.current}
          look={{ translateX: track(aside, 0), opacity: track(startsAt, 1) }}
          style={[styles.laid, on === "row" ? styles.right : styles.left, { width: wide }]}
        >
          <View style={[StyleSheet.absoluteFill, clipped, cut]}>
            <PaintedView painting={painting} mix={ownMix} style={turned(on, wide, room.height)} />
          </View>
        </MovedView>
      ) : null}
      {fades && isThere ? (
        <FadedEdge side="right" colour={colours.paper} width={grow(row.fades)} />
      ) : null}
    </View>
  );
}

function widthAt(
  on: "row" | "count",
  reach: number,
  width: number,
  grow: (size: number) => number,
): number {
  if (on === "count") return width * (count.least + (1 - count.least) * reach);
  return grow(row.least) + Math.max(0, width - grow(row.least + row.leaves)) * reach;
}

function mixAt(mix: PaintValue, reach: number): PaintValue {
  const usual = strength.least + (strength.most - strength.least) * reach;
  const asMixed = mix.strength / defaultPaint.strength;
  return { ...mix, ...mixed, strength: Math.min(1, usual * asMixed) };
}

/** The place of a painting, whose paint is deepest along its top, with its top at the side of what's
 *  `wide` and `tall` that it comes in from. */
function turned(on: "row" | "count", wide: number, tall: number): ViewStyle {
  return {
    position: "absolute",
    left: (wide - tall) / 2,
    top: (tall - wide) / 2,
    width: tall,
    height: wide,
    transform: [{ rotate: on === "row" ? "90deg" : "-90deg" }],
  };
}

const styles = StyleSheet.create({
  place: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, pointerEvents: "none" },
  laid: { position: "absolute", top: 0, bottom: 0 },
  right: { right: 0 },
  left: { left: 0 },
});
