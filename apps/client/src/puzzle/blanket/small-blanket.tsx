import {
  type Blanket,
  type Cloth,
  clothsOf,
  isTied,
  placeOnBoard,
  stillToCome,
} from "@foyer/shared";
import { Fragment, useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import {
  Blade,
  type Dye,
  drawnNumber,
  Hem,
  NumberDisc,
  NumberLeft,
  Ribbon,
  scissors,
  Weave,
} from "../../design/cloth";
import { useDesign } from "../../design/design";
import { Group } from "../../design/drawing";
import { drawnSquare } from "../../design/drawn-square";
import { Motion } from "../../design/motion";
import type { MovedLook } from "../../design/moved-look";
import { MovedView } from "../../design/moved-view";
import { movesAreInstant } from "../../design/reduced-motion";
import { blanketWaits, paces, puzzleWaits } from "../../design/tokens";
import { clipped, fromCorner } from "../../design/views";
import { LongCloth } from "./beside-board";
import type { Box } from "./board-layout";
import { MovedPart } from "./drawn-part";
import { dyeOf } from "./dye-of";
import { boxOfCloth, Ground, wholeBoard } from "./laid-cloths";
import type { ShownHow } from "./shown-how";
import { SleepingCat } from "./sleeping-cat";

const around = 10;
const withLong: Box = { x: -60, y: -10, width: 420, height: 350 };
const longAt = { x: -10, y: 240, smaller: 0.8 };
const scissorsAt = { x: -38, y: 280 };
const scissorsMove = { there: 0.62, down: 33, up: 14 };
const atOnce = 0.0001;
const untilCut: MovedLook = { opacity: { at: [1 - atOnce, 1], is: [1, 0] } };

/** A small board, `width` points wide, on which a blanket is made by itself, over and over, a cloth
 *  after another. The boards beside it start one after another, by their `index`. With reduced motion
 *  it stands still, with its first cloth laid. */
export function SmallBlanket({
  shows,
  width,
  index,
}: {
  shows: ShownHow;
  width: number;
  index: number;
}) {
  const { blanket, cut, goes } = shows;
  const { twist } = blanket;
  const made = useMemo(() => new Motion(0), []);
  const steps = goes.length + (cut > 0 ? 1 : 0);
  useEffect(() => makeByItself(made, { steps, isCut: cut > 0, index }), [made, steps, cut, index]);
  const box = cut > 0 ? withLong : boxAround(blanket);
  const scale = width / box.width;
  const cloths = clothsOf(blanket, cut);
  const whole = { width: box.width * scale, height: box.height * scale };
  const first = steps - goes.length;
  const { dark } = useDesign();
  const blend = dark ? styles.screened : styles.multiplied;
  return (
    <View aria-hidden style={[clipped, whole]}>
      <View style={[styles.over, whole, { left: -box.x * scale, top: -box.y * scale }]}>
        <View style={[styles.over, styles.isolated, whole]}>
          <Ground size={blanket.size} numbers={blanket.numbers} scale={scale} />
          {goes.map((_, each) => {
            const cloth = cloths[each] as Cloth;
            const comes = comesFrom(shows, each, scale);
            const at = boxOfCloth(cloth);
            const part = { at, scale, motion: made, look: comes };
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: a cloth is its place.
              <Fragment key={each}>
                <MovedPart {...part} style={{ ...fromCorner, ...blend }}>
                  <Weave cloth={cloth} dye={dyeOf(blanket, each)} />
                </MovedPart>
                <MovedPart {...part} style={fromCorner}>
                  <Hem cloth={cloth} />
                </MovedPart>
              </Fragment>
            );
          })}
        </View>
        {goes.map((go, each) => {
          const cloth = cloths[each] as Cloth;
          return isTied(cloth) ? (
            <MovedPart
              key={go.corner}
              at={boxOfCloth(cloth)}
              scale={scale}
              motion={made}
              look={comesFrom(shows, each, scale)}
              style={fromCorner}
            >
              <Ribbon cloth={cloth} dye={dyeOf(blanket, each)} />
            </MovedPart>
          ) : null;
        })}
        {twist?.is === "cat" ? (
          <SleepingCat at={cornerOf(blanket, twist.squares[0])} scale={scale} />
        ) : null}
        {twist?.is === "scissors" ? (
          <MovedView motion={made} look={untilCut} style={[styles.over, whole]}>
            <LongToCut
              cloth={twist.long}
              dye={dyeOf(blanket, blanket.cloths.length)}
              cut={cut}
              made={made}
              scale={scale}
            />
          </MovedView>
        ) : null}
        {Array.from({ length: goes.length + 1 }, (_, laid) => (
          <MovedPart
            // biome-ignore lint/suspicious/noArrayIndexKey: how many cloths lie says which one it is.
            key={laid}
            at={wholeBoard(blanket.size)}
            scale={scale}
            motion={made}
            look={shownWhile(laid === 0 ? -1 : first + laid, first + laid + 1)}
          >
            <Numbers shows={shows} laid={laid} />
          </MovedPart>
        ))}
      </View>
    </View>
  );
}

function comesFrom({ blanket, cut, goes }: ShownHow, each: number, scale: number): MovedLook {
  const { corner, from } = goes[each] as ShownHow["goes"][number];
  const isPart = cut > 0;
  const starts = each + (isPart ? 1 : 0);
  const to = placeOnBoard(blanket, corner);
  const at = [starts, starts + 1];
  const moved = (a: number, b: number) => ({
    at,
    is: [a * drawnSquare * scale, b * drawnSquare * scale],
  });
  const seen = isPart ? 1 : starts;
  return {
    translateX: moved(from.x, to.x),
    translateY: moved(from.y, to.y),
    scale: { at, is: [isPart ? longAt.smaller : 1, 1] },
    opacity: { at: [seen, seen + atOnce], is: [0, 1] },
  };
}

function LongToCut({
  cloth,
  dye,
  cut,
  made,
  scale,
}: {
  cloth: Cloth;
  dye: Dye;
  cut: number;
  made: Motion;
  scale: number;
}) {
  const { x, y, smaller } = longAt;
  const { width, height } = boxOfCloth(cloth);
  const at = { x, y, width: width * smaller, height: height * smaller };
  const line = x + cut * drawnSquare * smaller;
  const cuts: MovedLook = {
    translateX: { at: [0, scissorsMove.there], is: [0, (line - scissorsAt.x) * scale] },
    translateY: {
      at: [0, scissorsMove.there, 1],
      is: [0, scissorsMove.down * scale, scissorsMove.up * scale],
    },
    turn: { at: [0, scissorsMove.there], is: [0, -90] },
  };
  const lies = {
    x: scissorsAt.x - scissors.width / 2,
    y: scissorsAt.y - scissors.height / 2,
    ...scissors,
  };
  return (
    <>
      <LongCloth cloth={cloth} dye={dye} at={at} scale={scale} />
      <MovedPart at={lies} scale={scale} motion={made} look={cuts}>
        <Blade isOther={false} />
        <Blade isOther />
      </MovedPart>
    </>
  );
}

function Numbers({ shows, laid }: { shows: ShownHow; laid: number }) {
  const { blanket, cut, goes } = shows;
  const corners = goes.map(({ corner }, index) => (index < laid ? corner : null));
  return stillToCome(blanket, { corners, cut }).map((left, square) => {
    if (left === null || left === 0) return null;
    const { x, y } = cornerOf(blanket, square);
    const at = `translate(${x + 50 - drawnNumber.width / 2} ${y + 50 - drawnNumber.height / 2})`;
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: a square is its place.
      <Group key={square} transform={at}>
        <NumberDisc ring={null} />
        <NumberLeft left={left} />
      </Group>
    );
  });
}

function makeByItself(
  made: Motion,
  { steps, isCut, index }: { steps: number; isCut: boolean; index: number },
) {
  made.set(0);
  if (movesAreInstant()) {
    made.set(isCut ? 0 : 1);
    return;
  }
  let timer: ReturnType<typeof setTimeout>;
  const goOn = () => {
    const to = Math.round(made.value) + 1;
    if (to > steps) {
      made.set(0);
      timer = setTimeout(goOn, blanketWaits.first);
      return;
    }
    const wait = to === steps ? blanketWaits.last : blanketWaits.between;
    made.to(to, isCut && to === 1 ? paces.shownSnip : paces.shownCloth, () => {
      timer = setTimeout(goOn, wait);
    });
  };
  timer = setTimeout(goOn, blanketWaits.first + index * puzzleWaits.next);
  return () => {
    clearTimeout(timer);
    made.set(0);
  };
}

function shownWhile(from: number, to: number): MovedLook {
  return { opacity: { at: [from - atOnce, from, to - atOnce, to], is: [0, 1, 1, 0] } };
}

function boxAround({ size }: Blanket): Box {
  const width = size * drawnSquare + 2 * around;
  const rows = size * drawnSquare;
  return { x: -around, y: -around, width, height: rows + 2 * around };
}

function cornerOf(blanket: Blanket, square: number) {
  const { x, y } = placeOnBoard(blanket, square);
  return { x: x * drawnSquare, y: y * drawnSquare };
}

const styles = StyleSheet.create({
  over: { position: "absolute", left: 0, top: 0, pointerEvents: "none" },
  isolated: { isolation: "isolate" },
  multiplied: { mixBlendMode: "multiply" },
  screened: { mixBlendMode: "screen" },
});
