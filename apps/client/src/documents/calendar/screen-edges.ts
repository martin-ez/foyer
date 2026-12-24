import { Dimensions } from "react-native";

const wide = 28;
const goesAfter = 30;

/** Follows something held near the screen's left or right edge, to say when it goes on past it. */
export class ScreenEdges {
  #frames = 0;

  /** Which way what's held at `x` goes now, on this frame: 1 past the right edge, -1 past the left
   *  one, and 0 for nowhere yet. It rests there for a moment first, and for longer before it goes
   *  again. */
  past(x: number): -1 | 0 | 1 {
    const isAtEnd = x > Dimensions.get("window").width - wide;
    const by = x < wide ? -1 : isAtEnd ? 1 : 0;
    this.#frames = by === 0 ? 0 : this.#frames + 1;
    if (this.#frames <= goesAfter) return 0;
    this.#frames = -goesAfter;
    return by;
  }
}
