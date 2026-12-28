import {
  type Blanket,
  type Cloth,
  clothsOf,
  isTied,
  placeOnBoard,
  sizeOfCloth,
} from "@foyer/shared";
import { memo, useLayoutEffect, useRef } from "react";
import { type HostInstance, StyleSheet, View } from "react-native";
import { type Dye, Hem, Ribbon, Weave } from "../../design/cloth";
import { useDesign } from "../../design/design";
import { drawnSquare } from "../../design/drawn-square";
import { moveOnce } from "../../design/motion";
import { elementOf } from "../../design/moved-view";
import { PuzzleSquare } from "../../design/puzzle-square";
import { paces } from "../../design/tokens";
import type { Box } from "./board-layout";
import { DrawnPart, laid } from "./drawn-part";
import { dyeOf } from "./dye-of";

/** The squares of a blanket's board, in a drawing of all of it. */
export const Ground = memo(function Ground({
  size,
  numbers,
  scale,
}: Pick<Blanket, "size" | "numbers"> & { scale: number }) {
  return (
    <DrawnPart at={wholeBoard(size)} scale={scale}>
      {[...numbers].map((number, square) => {
        const { x, y } = placeOnBoard({ size }, square);
        const at = { x: x * drawnSquare, y: y * drawnSquare };
        // biome-ignore lint/suspicious/noArrayIndexKey: a square is its place.
        return number === "0" ? null : <PuzzleSquare key={square} at={at} kind="square" />;
      })}
    </DrawnPart>
  );
});

/** The cloths that lie on a board, over its squares. Their colours blend where they overlap, whichever
 *  was laid first, and the bows of their ribbons are above them all. The hem of the one that's `sewn`
 *  is sewn as it appears. */
export function LaidCloths({
  blanket,
  corners,
  cut,
  scale,
  sewn,
}: {
  blanket: Blanket;
  /** Where each cloth lies, or null for one that isn't on the board now. */
  corners: readonly (number | null)[];
  cut: number;
  scale: number;
  sewn: number | null;
}) {
  const on = clothsOf(blanket, cut).flatMap((cloth, index) => {
    const corner = corners[index] ?? null;
    if (corner === null) return [];
    const { x, y } = placeOnBoard(blanket, corner);
    const place = { cloth, dye: dyeOf(blanket, index), x: x * drawnSquare, y: y * drawnSquare };
    return [{ index, ...place }];
  });
  return (
    <>
      <View style={[styles.isolated, laid(wholeBoard(blanket.size), scale)]}>
        <Ground size={blanket.size} numbers={blanket.numbers} scale={scale} />
        {on.map(({ index, ...place }) => (
          <LaidCloth key={index} {...place} scale={scale} isSewn={sewn === index} />
        ))}
      </View>
      {on
        .filter(({ cloth }) => isTied(cloth))
        .map(({ index, cloth, dye, x, y }) => (
          <DrawnPart key={index} at={{ ...boxOfCloth(cloth), x, y }} scale={scale}>
            <Ribbon cloth={cloth} dye={dye} />
          </DrawnPart>
        ))}
    </>
  );
}

const hemParts = 4;

const LaidCloth = memo(function LaidCloth({
  cloth,
  dye,
  x,
  y,
  scale,
  isSewn,
}: {
  cloth: Cloth;
  dye: Dye;
  x: number;
  y: number;
  scale: number;
  isSewn: boolean;
}) {
  const { dark } = useDesign();
  const at = { ...boxOfCloth(cloth), x, y };
  return (
    <>
      <DrawnPart at={at} scale={scale} style={dark ? styles.screened : styles.multiplied}>
        <Weave cloth={cloth} dye={dye} />
      </DrawnPart>
      {isSewn ? (
        Array.from({ length: hemParts }, (_, part) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a part of the hem is its place.
          <SewnHem key={part} cloth={cloth} part={part} at={at} scale={scale} />
        ))
      ) : (
        <DrawnPart at={at} scale={scale}>
          <Hem cloth={cloth} />
        </DrawnPart>
      )}
    </>
  );
});

function SewnHem({
  cloth,
  part,
  at,
  scale,
}: {
  cloth: Cloth;
  part: number;
  at: Box;
  scale: number;
}) {
  const hem = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    if (!hem.current) return;
    const sewn = { at: [part / hemParts, (part + 1) / hemParts], is: [0, 1] };
    moveOnce(elementOf(hem.current), paces.hem, { opacity: sewn });
  }, [part]);
  return (
    <DrawnPart ref={hem} at={at} scale={scale}>
      <Hem cloth={cloth} part={{ of: hemParts, at: part }} />
    </DrawnPart>
  );
}

/** How large the drawing of a cloth is, from the corner it lies on. */
export function boxOfCloth(cloth: Cloth): Box {
  const { width, height } = sizeOfCloth(cloth);
  return { x: 0, y: 0, width: width * drawnSquare, height: height * drawnSquare };
}

/** All of a board, with the gaps along its edges. */
export function wholeBoard(size: number): Box {
  return { x: 0, y: 0, width: size * drawnSquare, height: size * drawnSquare };
}

const styles = StyleSheet.create({
  isolated: { position: "absolute", isolation: "isolate", pointerEvents: "none" },
  multiplied: { mixBlendMode: "multiply" },
  screened: { mixBlendMode: "screen" },
});
