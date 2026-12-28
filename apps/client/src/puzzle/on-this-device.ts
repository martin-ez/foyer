import { thisBrowser } from "../frame/this-browser";
import { clock } from "../household/clock";
import { games } from "./games";
import { Halfway } from "./halfway";
import { MadePuzzles } from "./made-puzzles";

/** The puzzles this device has made. */
export const madePuzzles = new MadePuzzles(thisBrowser.madePuzzles, games);

/** The puzzles someone left halfway on this device. */
export const halfway = new Halfway(thisBrowser.halfwayPuzzles);

/** Has the puzzles of today and the next days made, each day anew, until what it gives is called. */
export function followPuzzleDays(): () => void {
  const goOn = () => {
    const { today } = clock.get();
    madePuzzles.makeFrom(today);
    halfway.goOnTo(today);
  };
  goOn();
  const stopHearing = clock.follow(goOn);
  return () => {
    stopHearing();
    madePuzzles.stop();
  };
}
