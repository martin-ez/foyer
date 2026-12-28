import { useEffect, useLayoutEffect, useRef } from "react";
import { type HostInstance, StyleSheet, View } from "react-native";
import {
  OrangeCatBody,
  OrangeCatHead,
  OrangeCatTail,
  OrangeCatUnder,
  orangeCat,
} from "../../design/cats";
import type { Drawn } from "../../design/drawn-square";
import { type Motion, moveOnAndOn, moveOnce } from "../../design/motion";
import { type MovedLook, trackThrough } from "../../design/moved-look";
import { elementOf } from "../../design/moved-view";
import { blanketEnds, paces } from "../../design/tokens";
import { fromCorner } from "../../design/views";
import { DrawnPart, laid, MovedPart } from "./drawn-part";
import { partOfEnd } from "./part-of-end";

const breath = 0.03;
const lifts = 12;

/** The cat asleep on two squares, the left one of which starts at `at`. It breathes, lifts a little
 *  each time `stirred` goes up, and wakes up as the blanket `ends`. */
export function SleepingCat({
  at,
  scale,
  stirred = 0,
  ends,
}: {
  at: Drawn;
  scale: number;
  stirred?: number;
  ends?: Motion;
}) {
  const cat = useRef<HostInstance>(null);
  const body = useRef<HostInstance>(null);
  const { width, height, top } = orangeCat;
  const whole = { x: 0, y: 0, width, height };
  useEffect(() => {
    if (!body.current) return;
    const deep = (value: number) => (breath * (1 - Math.cos(2 * Math.PI * value))) / 2;
    return moveOnAndOn(elementOf(body.current), paces.breathes, {
      heighten: trackThrough((value) => 1 + deep(value), 12),
      translateY: trackThrough((value) => -orangeCat.foot * scale * deep(value), 12),
    });
  }, [scale]);
  useLayoutEffect(() => {
    if (stirred > 0 && cat.current) {
      moveOnce(elementOf(cat.current), paces.stirs, {
        translateY: { at: [0, 0.35, 1], is: [0, -lifts * scale, 0] },
      });
    }
  }, [stirred, scale]);
  return (
    <View ref={cat} style={[styles.cat, laid({ ...whole, x: at.x, y: at.y + top }, scale)]}>
      <DrawnPart at={whole} scale={scale}>
        <OrangeCatUnder />
      </DrawnPart>
      <DrawnPart ref={body} at={whole} scale={scale} style={fromCorner}>
        <OrangeCatBody />
      </DrawnPart>
      <DrawnPart at={whole} scale={scale}>
        <OrangeCatTail />
      </DrawnPart>
      {ends ? (
        <>
          <MovedPart at={whole} scale={scale} motion={ends} look={asleep}>
            <OrangeCatHead isAwake={false} />
          </MovedPart>
          <MovedPart at={whole} scale={scale} motion={ends} look={wakesUp(scale)}>
            <OrangeCatHead isAwake />
          </MovedPart>
        </>
      ) : (
        <DrawnPart at={whole} scale={scale}>
          <OrangeCatHead isAwake={false} />
        </DrawnPart>
      )}
    </View>
  );
}

const { after, lasts } = blanketEnds.awake;
const [opens, looksUp, settles] = [
  partOfEnd(after),
  partOfEnd(after + lasts / 2),
  partOfEnd(after + lasts),
];
const atOnce = 0.0001;
const asleep: MovedLook = { opacity: { at: [opens, opens + atOnce], is: [1, 0] } };

function wakesUp(scale: number): MovedLook {
  return {
    opacity: { at: [opens, opens + atOnce], is: [0, 1] },
    translateY: { at: [opens, looksUp, settles], is: [5 * scale, -6 * scale, 0] },
  };
}

const styles = StyleSheet.create({ cat: { position: "absolute", pointerEvents: "none" } });
