import type { Pen } from "./colours";
import { useDesign } from "./design";
import { Drawing, Path } from "./drawing";
import { icons } from "./icons";
import { Revealed } from "./revealed";
import { tickDrawn, useTicking } from "./ticking";
import { lines } from "./tokens";

/** The tick over the bottom right corner of a mark, once it's `tickedBy` someone, in the colour of
 *  their pen. It's `size` points wide, and goes `past` the corner. */
export function PenTick({
  tickedBy,
  size,
  line,
  past,
}: {
  tickedBy: Pen | null;
  size: number;
  line: "habitTick" | "gameTick";
  past: { right: number; bottom: number };
}) {
  const { colours, grow } = useDesign();
  const ticking = useTicking(tickedBy !== null);
  if (!tickedBy) return null;
  const width = grow(size);
  const place = { right: grow(-past.right), bottom: grow(-past.bottom), height: width };
  return (
    <Revealed
      motion={ticking.motion}
      shown={tickDrawn}
      width={width}
      style={[{ left: "auto" }, place]}
    >
      <Drawing width={width} height={width} box={[24, 24]}>
        <Path d={icons.habitDone} stroke={colours.pens[tickedBy]} strokeWidth={lines[line]} />
      </Drawing>
    </Revealed>
  );
}
