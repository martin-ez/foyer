import {
  type RefObject,
  use,
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type HostInstance, useWindowDimensions } from "react-native";
import { boxOf, hourAt } from "../calendar/day-grounds";
import { Day, type GroundOfDay, HeldOverDay, useHoldingOverDay } from "../calendar/day-page";
import { minuteOfDay } from "../calendar/minute-of-day";
import { Chooser } from "../design/chooser";
import { type Design, useDesign } from "../design/design";
import { elementOf } from "../design/moved-view";
import { useTurning } from "../design/turning";
import {
  ByTitle,
  fitsByTitle,
  isLargeText,
  roomUnderTitle,
  type TitleWords,
} from "../frame/by-title";
import { PagePartsContext } from "../frame/parts";
import { Store, useStore } from "../frame/store";
import { TurningPage } from "../frame/turning-page";
import type { HoursForList } from "../moving/hold";
import { useHolding } from "../moving/holding-context";
import { useHolds } from "../moving/use-holds";
import { AddsHere } from "../writing/dated-rows";
import { useEditor } from "../writing/editor-context";
import { Paper } from "../writing/paper";
import { useClock } from "./clock";
import { dayInWeek, weekdayAndDate } from "./date-words";
import { useRead } from "./household-context";
import { TodayList } from "./today-list";
import { type TodayShows, todayShows } from "./today-shows";

/** Today where nothing's beside it: its list or its hours, by a switch beside the title or a swipe.
 *  The hours are the calendar's day. A row carried over the switch opens them, still held, to get
 *  its time there. */
export function TodayOnPhone() {
  const { today } = useClock();
  const parts = use(PagePartsContext);
  const editor = useEditor();
  const design = useDesign();
  const { width } = useWindowDimensions();
  const rowHolding = useHolding();
  const at = useSyncExternalStore(todayShows.follow, () => todayShows.get(today));
  const [goingTo] = useState(() => new Store<TodayShows | null>(null));
  const [unfolded, setUnfolded] = useState(false);
  const turning = useTurning(
    at,
    (by) => {
      goingTo.set(null);
      todayShows.set(showsAfter(by), today);
      setUnfolded(false);
    },
    {
      byTouch: true,
      hasMore: (by) => showsAfter(by) !== at,
      canSwipe: () => editor.on.get() === null,
      onTurning: (by) => {
        goingTo.set(showsAfter(by));
        editor.stop();
        if (!rowHolding.held.get()) rowHolding.stop();
      },
    },
  );
  const { turn } = turning;
  const ground = useRef<GroundOfDay>({ hours: null, firstHour: 0 }).current;
  const holding = useHoldingOverDay(today, ground, turning, {
    turn: null,
    showsTasks: unfolded,
    onMoved: ({ on }) => {
      if (on === null) setUnfolded(false);
    },
  });
  const paper = useMemo(() => new Paper("today", "today", { day: today }), [today]);
  const opener = useRef<HostInstance>(null);
  const { hour: hourTall } = design.sizes;
  const hours = useMemo<HoursForList>(
    () => ({
      areShown: () => todayShows.get(today) === "hours",
      opener: () => opener.current && elementOf(opener.current),
      open: () => turn(1),
      placeAt: ({ y }) => {
        const { hours: element, firstHour } = ground;
        if (!element) return null;
        const { top, bottom } = boxOf(element);
        return y < top || y > bottom
          ? null
          : hourAt({ day: today, element, firstHour, hourTall }, y);
      },
    }),
    [today, turn, ground, hourTall],
  );
  useHolds(paper, parts, hours);
  const opensAt = useCallback(
    (id: string) => {
      const { scroll } = parts;
      const { hours, firstHour } = ground;
      if (id !== "hours" || !scroll || !hours) return 0;
      const hoursTop = boxOf(hours).top - boxOf(scroll).top + scroll.scrollTop;
      const nowIsAt = hoursTop + (minuteOfDay() / 60 - firstHour) * hourTall;
      const tall = scroll.clientHeight;
      return nowIsAt < tall * inViewUntil ? 0 : nowIsAt - tall / 2;
    },
    [parts, ground, hourTall],
  );
  const isReady = useDeferredValue(true, false);
  const { title, isUnder } = titleOf(today, design, width);
  const drawn = isReady ? both : both.filter((each) => each === at);
  return (
    <TurningPage
      seed="today"
      hue="today"
      at={at}
      sheets={drawn.map((id) => ({ id, ...title }))}
      turning={turning}
      buttons={null}
      underTitle={isUnder ? roomUnderTitle(design) : 0}
      opensAt={opensAt}
      over={
        <>
          <ByTitle isUnder={isUnder}>
            <ListOrHours at={at} goingTo={goingTo} opener={opener} onTurn={turn} />
          </ByTitle>
          <HeldOverDay holding={holding} />
        </>
      }
    >
      {(id, isShown) =>
        id === "hours" ? (
          <Day
            key={today}
            day={today}
            unfolded={unfolded}
            onUnfold={setUnfolded}
            isShown={isShown}
            isTodayPage
            holding={holding}
            ground={ground}
          />
        ) : (
          <>
            <TodayList paper={paper} />
            {isShown ? <AddsHere paper={paper} /> : null}
          </>
        )
      }
    </TurningPage>
  );
}

const both: readonly TodayShows[] = ["list", "hours"];
const inViewUntil = 0.8;

function showsAfter(by: number): TodayShows {
  return by > 0 ? "hours" : "list";
}

function ListOrHours({
  at,
  goingTo,
  opener,
  onTurn,
}: {
  at: TodayShows;
  goingTo: Store<TodayShows | null>;
  opener: RefObject<HostInstance | null>;
  onTurn: (by: number) => void;
}) {
  const { over } = useHolding();
  const isAimed = useRead(over, (now) => now !== null && "opens" in now);
  const chosen = useStore(goingTo) ?? at;
  return (
    <Chooser
      name="View"
      choices={[
        { choice: "list", says: "List" },
        { choice: "hours", says: "Hours", isAimed, view: opener },
      ]}
      chosen={chosen}
      isSnug
      onChoose={(choice) => {
        if (choice !== chosen) onTurn(choice === "hours" ? 1 : -1);
      }}
    />
  );
}

const chooserWide = 120;

function titleOf(
  today: string,
  design: Design,
  width: number,
): { title: TitleWords; isUnder: boolean } {
  const name = "Today";
  const dated = [weekdayAndDate(today), dayInWeek(today)].map((beside) => ({ name, beside }));
  const fits = (wide: number) => (title: TitleWords) => fitsByTitle(title, wide, design, width);
  const beside = isLargeText(design) ? undefined : dated.find(fits(chooserWide));
  if (beside) return { title: beside, isUnder: false };
  return { title: dated.find(fits(0)) ?? { name }, isUnder: true };
}
