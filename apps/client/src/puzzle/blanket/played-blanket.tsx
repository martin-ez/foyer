import { type Blanket, laidAsSolved, type SolvedGame } from "@foyer/shared";
import { useMemo, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { useDesign } from "../../design/design";
import { useMotionTo } from "../../design/motion";
import { paces, puzzleBoard, puzzleColumns } from "../../design/tokens";
import { leavesMoves, saidAsPicture } from "../../design/views";
import { useStore } from "../../frame/store";
import type { BoardProps, PageRoom } from "../game";
import { BlanketBoard } from "./blanket-board";
import { type BlanketGame, boardOf, type OnBoard } from "./blanket-game";
import { type BlanketLayout, layBlanket, type ToLayOut, toLayOut } from "./board-layout";
import { ClothsToLay } from "./cloths-to-lay";
import { laid } from "./drawn-part";
import { Ground } from "./laid-cloths";
import { LayingHands } from "./laying-hands";

/** The blanket on its page, which someone makes, or only looks at once it's finished. One that was
 *  finished on another device looks as it did there. */
export function PlayedBlanket({
  name,
  play: game,
  isPlayed,
  solved,
  room,
  takesFocus,
  stays,
}: BoardProps<BlanketGame>) {
  const { blanket } = game;
  const around = useRef<HostInstance>(null);
  const now = useStore(game.shown);
  const shown = useMemo(
    () => (isPlayed ? now : finishedAs(blanket, now, solved)),
    [blanket, now, isPlayed, solved],
  );
  const layout = useLayout(toLayOut(blanket), room, !isPlayed);
  const latest = useRef(layout);
  latest.current = layout;
  const hands = useMemo(() => new LayingHands(game, () => latest.current), [game]);
  const ends = useMotionTo(shown?.isFinished ? 1 : 0, paces.blanketEnds);
  const { whole, finished, scale } = layout;
  const size = { width: whole.width * scale, height: whole.height * scale };
  const kept = { ...finished, x: finished.x - whole.x, y: finished.y - whole.y };
  return (
    <View
      ref={around}
      {...(isPlayed ? {} : saidAsPicture("The blanket, finished"))}
      style={[size, isPlayed ? leavesMoves : null]}
    >
      <View aria-hidden style={size}>
        <View ref={stays} style={[{ position: "absolute" }, laid(kept, scale)]} />
        {shown ? (
          <BlanketBoard
            blanket={blanket}
            shown={shown}
            layout={layout}
            moves={{ carried: hands.carried, snips: hands.snips, ends }}
          />
        ) : (
          <BareBoard blanket={blanket} layout={layout} />
        )}
      </View>
      {isPlayed ? (
        <ClothsToLay
          name={name}
          hands={hands}
          layout={layout}
          around={around}
          takesFocus={takesFocus}
        />
      ) : null}
    </View>
  );
}

/** The room a blanket of a day takes while it isn't made yet. */
export function EmptyBlanket({ lays, room }: { lays: ToLayOut; room: PageRoom }) {
  const { whole, scale } = useLayout(lays, room, false);
  return <View style={{ width: whole.width * scale, height: whole.height * scale }} />;
}

function BareBoard({ blanket, layout }: { blanket: Blanket; layout: BlanketLayout }) {
  const { whole, scale } = layout;
  const place = { position: "absolute", left: -whole.x * scale, top: -whole.y * scale } as const;
  return (
    <View style={place}>
      <Ground size={blanket.size} numbers={blanket.numbers} scale={scale} />
    </View>
  );
}

function useLayout(lays: ToLayOut, { width, height, across }: PageRoom, isFinished: boolean) {
  const { grow } = useDesign();
  const isWide = !isFinished && across >= grow(puzzleColumns.from);
  const { size, numbers, cloths, long } = lays;
  return useMemo(() => {
    const room = {
      width: isWide ? Math.min(across, puzzleBoard.withBeside) : width,
      height: isFinished ? Math.min(width, height) : height,
    };
    return layBlanket({ size, numbers, cloths, long }, room, { isWide, isFinished });
  }, [size, numbers, cloths, long, width, height, across, isWide, isFinished]);
}

function finishedAs(blanket: Blanket, now: OnBoard, solved: SolvedGame | null): OnBoard | null {
  if (!solved?.blanket) return now;
  const { corners, cut } = laidAsSolved(blanket, solved.blanket) ?? {};
  if (!corners || cut === undefined) return null;
  const isSame = now.isFinished && now.laid.cut === cut && `${now.laid.corners}` === `${corners}`;
  return isSame ? now : boardOf(blanket, { corners, cut });
}
