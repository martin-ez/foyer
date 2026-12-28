import { type Cloth, sizeOfCloth } from "@foyer/shared";
import { useMemo } from "react";
import { StyleSheet } from "react-native";
import { ClothShadow, type Dye, Hem, Ribbon, Weave } from "../../design/cloth";
import { drawnSquare } from "../../design/drawn-square";
import type { MovedLook } from "../../design/moved-look";
import { MovedView } from "../../design/moved-view";
import { onOwnLayer } from "../../design/views";
import type { Place } from "./board-layout";
import { type CarriedCloth, lies } from "./carried-cloth";
import { MovedPart } from "./drawn-part";

const held = { scale: 1.03, opacity: 0.93, shadow: { x: 7.7, y: 22 } };
const shadowBeside = 4;
const farthest = 10_000;

/** The cloth that `carried` moves, drawn above the board. It goes back to its place `beside` it. */
export function HeldCloth({
  carried,
  cloth,
  dye,
  scale,
  beside,
}: {
  carried: CarriedCloth;
  cloth: Cloth;
  dye: Dye;
  scale: number;
  beside: Place;
}) {
  const { width, height } = sizeOfCloth(cloth);
  const at = { x: 0, y: 0, width: width * drawnSquare, height: height * drawnSquare };
  const box = { width: at.width * scale, height: at.height * scale };
  const looks = useMemo(() => {
    const along = (half: number) => ({
      at: [-farthest, farthest],
      is: [(-farthest - half) * scale, (farthest - half) * scale],
    });
    const { onBoard, held: up, beside: aside } = lies;
    const lifted = (is: readonly [number, number, number]) => ({ at: [onBoard, up, aside], is });
    const falls = (shadow: number) => shadow * scale;
    return {
      x: { translateX: along(at.width / 2) },
      y: { translateY: along(at.height / 2) },
      leans: { turn: { at: [-90, 90], is: [-90, 90] } },
      lifted: {
        scale: lifted([1, held.scale, beside.scale]),
        turn: lifted([0, 0, beside.turned]),
      },
      cloth: { opacity: lifted([1, held.opacity, 1]) },
      shadow: {
        translateX: lifted([0, falls(held.shadow.x), 0]),
        translateY: lifted([0, falls(held.shadow.y), falls(shadowBeside / beside.scale)]),
      },
    } satisfies Record<string, MovedLook>;
  }, [scale, at.width, at.height, beside.scale, beside.turned]);
  const part = { at, scale, motion: carried.lifted, style: onOwnLayer };
  const { x, y } = carried.cameFrom;
  const reach: MovedLook = {
    translateX: { at: [0, 1], is: [0, x * scale] },
    translateY: { at: [0, 1], is: [0, y * scale] },
  };
  return (
    <MovedView motion={carried.x} look={looks.x} style={[styles.held, box]}>
      <MovedView motion={carried.y} look={looks.y} style={box}>
        <MovedView motion={carried.reach} look={reach} style={box}>
          <MovedView motion={carried.leans} look={looks.leans} style={box}>
            <MovedView motion={carried.lifted} look={looks.lifted} style={box}>
              <MovedPart {...part} look={looks.shadow}>
                <ClothShadow cloth={cloth} />
              </MovedPart>
              <MovedPart {...part} look={looks.cloth}>
                <Weave cloth={cloth} dye={dye} />
                <Hem cloth={cloth} />
                <Ribbon cloth={cloth} dye={dye} />
              </MovedPart>
            </MovedView>
          </MovedView>
        </MovedView>
      </MovedView>
    </MovedView>
  );
}

const styles = StyleSheet.create({
  held: { position: "absolute", left: 0, top: 0, zIndex: 1, pointerEvents: "none" },
});
