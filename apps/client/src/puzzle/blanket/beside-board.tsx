import { type Blanket, type Cloth, clothsOf } from "@foyer/shared";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import {
  Blade,
  ClothAway,
  ClothShadow,
  CutLine,
  type Dye,
  Hem,
  Ribbon,
  scissors,
  Weave,
} from "../../design/cloth";
import { type Drawn, drawnSquare } from "../../design/drawn-square";
import type { Motion } from "../../design/motion";
import { type MovedLook, track, trackThrough } from "../../design/moved-look";
import { MovedView } from "../../design/moved-view";
import { type BlanketLayout, type Box, longScale, placeBeside } from "./board-layout";
import { DrawnPart, laid, MovedPart } from "./drawn-part";
import { dyeOf } from "./dye-of";
import { boxOfCloth } from "./laid-cloths";

/** The cloths that wait beside a board, and an outline for each that's away. */
export function ClothsBeside({
  blanket,
  layout,
  cut,
  isAway,
}: {
  blanket: Blanket;
  layout: BlanketLayout;
  cut: number;
  isAway: (index: number) => boolean;
}) {
  return clothsOf(blanket, cut).map((cloth, index) => {
    const { x, y, scale, turned } = placeBeside(layout, blanket, cut, index);
    return (
      <WaitingCloth
        // biome-ignore lint/suspicious/noArrayIndexKey: a cloth is its place.
        key={index}
        cloth={cloth}
        dye={dyeOf(blanket, index)}
        x={x}
        y={y}
        scale={layout.scale}
        smaller={scale}
        turned={turned}
        isAway={isAway(index)}
      />
    );
  });
}

const under = 4;

const WaitingCloth = memo(function WaitingCloth({
  cloth,
  dye,
  x,
  y,
  scale,
  smaller,
  turned,
  isAway,
}: {
  cloth: Cloth;
  dye: Dye;
  x: number;
  y: number;
  scale: number;
  smaller: number;
  turned: number;
  isAway: boolean;
}) {
  const at = boxOfCloth(cloth);
  const [width, height] = [at.width * smaller, at.height * smaller];
  const place = laid({ x: x - width / 2, y: y - height / 2, width, height }, scale);
  const drawn = scale * smaller;
  return (
    <View style={[styles.waits, place, { transform: [{ rotate: `${turned}deg` }] }]}>
      {isAway ? (
        <DrawnPart at={at} scale={drawn}>
          <ClothAway cloth={cloth} />
        </DrawnPart>
      ) : (
        <>
          <DrawnPart at={{ ...at, y: under / smaller }} scale={drawn}>
            <ClothShadow cloth={cloth} />
          </DrawnPart>
          <DrawnPart at={at} scale={drawn}>
            <Weave cloth={cloth} dye={dye} />
            <Hem cloth={cloth} />
            <Ribbon cloth={cloth} dye={dye} />
          </DrawnPart>
        </>
      )}
    </View>
  );
});

/** The long cloth before it's cut, as large as `at` says, with a dotted line at each place to cut
 *  it. */
export const LongCloth = memo(function LongCloth({
  cloth,
  dye,
  at,
  scale,
}: {
  cloth: Cloth;
  dye: Dye;
  at: Box;
  scale: number;
}) {
  const whole = boxOfCloth(cloth);
  const lines = Math.round(whole.width / drawnSquare) - 1;
  const smaller = at.width / whole.width;
  const drawn = scale * smaller;
  const longer = smaller / longScale;
  return (
    <>
      <View style={[styles.waits, laid(at, scale)]}>
        <DrawnPart at={{ ...whole, y: under / smaller }} scale={drawn}>
          <ClothShadow cloth={cloth} />
        </DrawnPart>
        <DrawnPart at={whole} scale={drawn}>
          <Weave cloth={cloth} dye={dye} />
          <Hem cloth={cloth} />
        </DrawnPart>
      </View>
      {Array.from({ length: lines }, (_, line) => {
        const x = at.x + (line + 1) * drawnSquare * smaller;
        return (
          <DrawnPart
            // biome-ignore lint/suspicious/noArrayIndexKey: a line is its place.
            key={line}
            at={{ x: x / longer - 4, y: at.y / longer - 9, width: 8, height: 80 }}
            scale={scale * longer}
          >
            <CutLine />
          </DrawnPart>
        );
      })}
    </>
  );
});

const [bites, wide] = [2.5, 20];
const opens = trackThrough((value) => wide * (1 - Math.abs(Math.cos(value * Math.PI * bites))), 24);
const closes: MovedLook = { turn: { ...opens, is: opens.is.map((turned) => -turned) } };

/** The scissors beside the long cloth, or on their way up a dotted line at `cuts` as `snips` goes. */
export function Scissors({
  at,
  cuts,
  snips,
  scale,
}: {
  /** The middle of the scissors as they lie. */
  at: Drawn;
  /** The bottom and the top of the line they go up, for their middle. */
  cuts: { x: number; from: number; to: number } | null;
  snips: Motion;
  scale: number;
}) {
  const { width, height } = scissors;
  const [x, y] = [cuts?.x ?? at.x, cuts?.from ?? at.y];
  const place = laid({ x: x - width / 2, y: y - height / 2, width, height }, scale);
  const size = { width: width * scale, height: height * scale };
  const goesUp: MovedLook = {
    translateY: track(0, cuts ? (cuts.to - cuts.from) * scale : 0),
  };
  const whole = { x: 0, y: 0, width, height };
  return (
    <View style={[styles.waits, place]}>
      <MovedView motion={snips} look={goesUp} style={size}>
        <View style={[size, cuts ? styles.pointsUp : null]}>
          <MovedPart at={whole} scale={scale} motion={snips} look={{ turn: opens }}>
            <Blade isOther={false} />
          </MovedPart>
          <MovedPart at={whole} scale={scale} motion={snips} look={closes}>
            <Blade isOther />
          </MovedPart>
        </View>
      </MovedView>
    </View>
  );
}

const styles = StyleSheet.create({
  waits: { position: "absolute", pointerEvents: "none" },
  pointsUp: { transform: [{ rotate: "-90deg" }] },
});
