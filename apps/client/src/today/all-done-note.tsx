import {
  createContext,
  type ReactNode,
  use,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Animated, View } from "react-native";
import { HandWriting } from "../design/handwriting";
import { moveAt } from "../design/motion";
import { paces } from "../design/tokens";
import { useHousehold } from "../shell/household";
import { useToday } from "../shell/today";
import { dayList, daySpaces, doneTasks, listedItems } from "../tasks/task-lists";

/** "all done today" under Today's list, as `AllDoneProvider` keeps it. */
export type AllDone = {
  /** Whether "all done today" is written under Today's list. */
  written: boolean;
  /** Writes it, once the signed-in member has ticked the last open task of today. */
  write: () => void;
};

const AllDoneContext = createContext<AllDone | null>(null);

/** Keeps "all done today" under Today's list for the rest of the day once it's written, on this
 *  device alone and never saved: a task open today, such as a new one, takes it away. */
export function AllDoneProvider({ children }: { children: ReactNode }) {
  const { state } = useHousehold();
  const today = useToday();
  const [writtenOn, setWrittenOn] = useState<string | null>(null);
  const writtenToday = writtenOn === today;
  const openToday =
    writtenToday &&
    dayList(
      today,
      today,
      daySpaces(state),
      listedItems(state),
      doneTasks(state.items, state.completions.values()),
    ).length > 0;
  const stale = writtenOn !== null && (!writtenToday || openToday);
  useEffect(() => {
    if (stale) setWrittenOn(null);
  }, [stale]);
  const written = writtenToday && !openToday;
  const allDone = useMemo(() => ({ written, write: () => setWrittenOn(today) }), [written, today]);
  return <AllDoneContext value={allDone}>{children}</AllDoneContext>;
}

/** "all done today" under Today's list, as `AllDoneProvider` keeps it. Needs an `AllDoneProvider`
 *  around the calling component. */
export function useAllDone(): AllDone {
  const allDone = use(AllDoneContext);
  if (!allDone) throw new Error("useAllDone needs an AllDoneProvider around it.");
  return allDone;
}

/** "all done today", written by hand in `colour` while `written`: once it's written while shown,
 *  after the tick's marks are drawn, and at once when it was written before. Taken away, it fades.
 *  Ink is a mark, not a move, so it's written with Reduce Motion on too. */
export function AllDoneNote({ written, colour }: { written: boolean; colour: string }) {
  const [shown, setShown] = useState(written);
  const [drawn] = useState(() => new Animated.Value(written ? 1 : 0));
  const [left] = useState(() => new Animated.Value(1));
  const was = useRef(written);
  if (written && !shown) setShown(true);
  useLayoutEffect(() => {
    const before = was.current;
    was.current = written;
    if (before === written) return;
    if (written) {
      drawn.setValue(0);
      left.setValue(1);
      const writing = Animated.sequence([
        Animated.delay(paces.ink.duration + paces.strike.duration + paces.fade.duration),
        moveAt(drawn, 1, paces.handwriting, false),
      ]);
      writing.start();
      return () => writing.stop();
    }
    const fading = moveAt(left, 0, paces.fade, false);
    fading.start(({ finished }) => {
      if (finished) setShown(false);
    });
    return () => fading.stop();
  }, [written, drawn, left]);
  if (!shown) return null;
  return (
    <Animated.View style={{ opacity: left }}>
      <View role="img" aria-label="All done today">
        <HandWriting words="all done today" colour={colour} drawn={drawn} />
      </View>
    </Animated.View>
  );
}
