import type { ReactNode } from "react";
import { View } from "react-native";
import type { Pen } from "./colours";
import { useDesign } from "./design";
import { Drawing } from "./drawing";
import { PenTick } from "./pen-tick";
import { gameRow } from "./tokens";

/** The picture of a game of the daily puzzle, with a tick over it once someone solved it. */
export function GameMark({
  picture,
  solvedBy,
}: {
  /** What's in a drawing of 24 by 24. */
  picture: ReactNode;
  solvedBy: Pen | null;
}) {
  const { grow } = useDesign();
  const side = grow(gameRow.picture);
  return (
    <View style={{ width: side, height: side }}>
      <Drawing width={side} height={side} box={[24, 24]}>
        {picture}
      </Drawing>
      <PenTick
        tickedBy={solvedBy}
        size={gameRow.tick}
        line="gameTick"
        past={{ right: 9, bottom: 5 }}
      />
    </View>
  );
}
