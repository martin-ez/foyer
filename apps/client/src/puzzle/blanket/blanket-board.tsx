import {
  type Blanket,
  type Cloth,
  clothsOf,
  placeOnBoard,
  sizeOfCloth,
  squaresUnder,
} from "@foyer/shared";
import { View } from "react-native";
import { ClothLands } from "../../design/cloth";
import { drawnSquare } from "../../design/drawn-square";
import type { Motion } from "../../design/motion";
import { blanketWaits } from "../../design/tokens";
import { ClothsBeside, LongCloth, Scissors } from "./beside-board";
import { PassingLight, SeamAndFringe } from "./blanket-end";
import { leftOn, type OnBoard } from "./blanket-game";
import { type BlanketLayout, middleOn, placeBeside } from "./board-layout";
import { NumberOnSquare, Refuses } from "./board-numbers";
import type { CarriedCloth } from "./carried-cloth";
import { DrawnPart } from "./drawn-part";
import { dyeOf } from "./dye-of";
import { HeldCloth } from "./held-cloth";
import { boxOfCloth, LaidCloths } from "./laid-cloths";
import { SleepingCat } from "./sleeping-cat";

/** What moves on a board besides its cloths: the one that's carried, the scissors as they cut, and
 *  the end once it's finished. */
export type Moves = { carried: CarriedCloth; snips: Motion; ends: Motion };

/** A blanket as it's drawn, from the top left corner of all its layout shows: the board with the
 *  cloths on it, those beside it, the numbers of its squares, and the cloth that someone holds. */
export function BlanketBoard({
  blanket,
  shown,
  layout,
  moves,
}: {
  blanket: Blanket;
  shown: OnBoard;
  layout: BlanketLayout;
  moves: Moves;
}) {
  const { laid, held, change, refused, cutting, isFinished } = shown;
  const { scale, whole, long } = layout;
  const cloths = clothsOf(blanket, laid.cut);
  const corners = laid.corners.map((corner, index) => (index === held?.index ? null : corner));
  const heldCloth = held ? (cloths[held.index] as Cloth) : null;
  const landsOn = held && !held.isLetGo && held.over !== null ? held.over : null;
  const stripe = blanket.twist?.is === "scissors" && laid.cut === 0 ? blanket.twist.long : null;
  return (
    <View
      style={{
        position: "absolute",
        left: -whole.x * scale,
        top: -whole.y * scale,
        width: (whole.x + whole.width) * scale,
        height: (whole.y + whole.height) * scale,
      }}
    >
      <LaidCloths
        blanket={blanket}
        corners={corners}
        cut={laid.cut}
        scale={scale}
        sewn={change.laid}
      />
      {isFinished ? null : (
        <ClothsBeside
          blanket={blanket}
          layout={layout}
          cut={laid.cut}
          isAway={(index) => index === held?.index || (laid.corners[index] ?? null) !== null}
        />
      )}
      {stripe && long ? (
        <>
          <LongCloth
            cloth={stripe}
            dye={dyeOf(blanket, blanket.cloths.length)}
            at={long}
            scale={scale}
          />
          <Scissors
            at={{ x: long.x - 34, y: long.y + long.height / 2 }}
            cuts={
              cutting > 0
                ? {
                    x: long.x + (cutting * long.width) / sizeOfCloth(stripe).width,
                    from: long.y + long.height / 2 + 58,
                    to: long.y + long.height / 2 - 14,
                  }
                : null
            }
            snips={moves.snips}
            scale={scale}
          />
        </>
      ) : null}
      {isFinished ? (
        <SeamAndFringe blanket={blanket} laid={laid} scale={scale} ends={moves.ends} />
      ) : null}
      {heldCloth && held && landsOn !== null ? (
        <DrawnPart
          at={{ ...boxOfCloth(heldCloth), ...drawnCorner(blanket, landsOn) }}
          scale={scale}
        >
          <ClothLands
            cloth={heldCloth}
            dye={dyeOf(blanket, held.index)}
            fits={held.cant.length === 0}
          />
        </DrawnPart>
      ) : null}
      {blanket.twist?.is === "cat" ? (
        <SleepingCat
          at={drawnCorner(blanket, blanket.twist.squares[0])}
          scale={scale}
          stirred={wentUnderCat(blanket, shown) ? change.count : 0}
          ends={moves.ends}
        />
      ) : null}
      {isFinished ? (
        <PassingLight blanket={blanket} scale={scale} ends={moves.ends} />
      ) : (
        <Numbers blanket={blanket} shown={shown} scale={scale} />
      )}
      {refused.squares
        .filter((square) => blanket.numbers[square] !== "0")
        .map((square) => (
          <Refuses
            key={`${refused.count},${square}`}
            {...drawnCorner(blanket, square)}
            scale={scale}
          />
        ))}
      {heldCloth && held ? (
        <HeldCloth
          carried={moves.carried}
          cloth={heldCloth}
          dye={dyeOf(blanket, held.index)}
          scale={scale}
          beside={placeBeside(layout, blanket, laid.cut, held.index)}
        />
      ) : null}
    </View>
  );
}

function Numbers({ blanket, shown, scale }: { blanket: Blanket; shown: OnBoard; scale: number }) {
  const { laid, held, change } = shown;
  const left = leftOn(blanket, shown);
  const cloths = clothsOf(blanket, laid.cut);
  const under =
    held && !held.isLetGo && held.over !== null
      ? squaresUnder(blanket, cloths[held.index] as Cloth, placeOnBoard(blanket, held.over))
      : null;
  const corner = change.laid === null ? null : laid.corners[change.laid];
  const cameDown =
    change.laid === null || corner === null || corner === undefined
      ? null
      : middleOn(blanket, cloths[change.laid] as Cloth, corner);
  return left.map((count, square) => {
    if (count === null || blanket.numbers[square] === "0") return null;
    const { x, y } = drawnCorner(blanket, square);
    const was = change.was[square] ?? 0;
    const hasTurned = held === null && was !== change.now[square];
    const half = drawnSquare / 2;
    const far = cameDown ? Math.hypot(x + half - cameDown.x, y + half - cameDown.y) : 0;
    return (
      <NumberOnSquare
        // biome-ignore lint/suspicious/noArrayIndexKey: a square is its place.
        key={square}
        x={x}
        y={y}
        scale={scale}
        left={count}
        isUnderHeld={under?.includes(square) ?? false}
        turned={hasTurned ? change.count : 0}
        was={was}
        after={(far / drawnSquare) * blanketWaits.ripple}
      />
    );
  });
}

function wentUnderCat(blanket: Blanket, { laid, change }: OnBoard): boolean {
  const { twist } = blanket;
  const corner = change.laid === null ? null : laid.corners[change.laid];
  if (twist?.is !== "cat" || change.laid === null || typeof corner !== "number") return false;
  const cloth = clothsOf(blanket, laid.cut)[change.laid] as Cloth;
  const covered = squaresUnder(blanket, cloth, placeOnBoard(blanket, corner)) ?? [];
  return twist.squares.some((square) => covered.includes(square));
}

function drawnCorner(blanket: Pick<Blanket, "size">, square: number) {
  const { x, y } = placeOnBoard(blanket, square);
  return { x: x * drawnSquare, y: y * drawnSquare };
}
