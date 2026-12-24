import { addDays, addMonths, isIsoDate } from "@foyer/shared/documents";
import {
  type ReactNode,
  use,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type HostInstance, StyleSheet, useWindowDimensions, View } from "react-native";
import { Chooser } from "../design/chooser";
import { stylesFrom } from "../design/design";
import { elementOf } from "../design/moved-view";
import { PlacePaint } from "../design/paint";
import { calendarShares } from "../design/tokens";
import { useAround, useTurning } from "../design/turning";
import { fromCorner } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { PagePartsContext, useFading } from "../frame/parts";
import { useStore } from "../frame/store";
import { TopOfPage } from "../frame/top-of-page";
import { lastOf } from "../frame/trail";
import { Sheets, TurnButtons } from "../frame/turning-page";
import { calendarAt, calendarShows, firstOf, showCalendarAt } from "../household/calendar-at";
import { useClock } from "../household/clock";
import { monthName } from "../household/date-words";
import { useRead, useView } from "../household/household-context";
import { useEditor } from "../writing/editor-context";
import { Paper } from "../writing/paper";
import { EventCard } from "./event-card";
import { eventCardOf } from "./other-events";
import { SmallMonth } from "./small-month";
import { useCarrying } from "./use-carrying";
import { type ScrolledHours, Week } from "./week";
import { fewDays, shownDays } from "./week-layout";
import { WideMonth } from "./wide-month";

/** The calendar on a wide screen: a week by its hours, or a month. The arrows and a swipe turn to the
 *  one before or after, and what's opened from it goes beside it. */
export function CalendarPage() {
  const { today } = useClock();
  const { places } = useFrame();
  const editor = useEditor();
  const parts = use(PagePartsContext);
  const { width } = useWindowDimensions();
  const isBeside = useStore(parts.opened) !== null;
  const isNarrow = width <= calendarShares.from;
  const isFew = isBeside && isNarrow;
  const shows = useStore(calendarShows);
  const { day: openedAt, from } = useDeferredValue(useStore(calendarAt));
  const day = openedAt ?? today;
  const isWeek = shows === "week";
  const [first = day] = shownDays(day, from, isFew);
  const at = isWeek ? first : firstOf(day);
  const count = isFew ? fewDays : 7;
  const turned = useCallback(
    (sheet: string, by: number) =>
      isWeek ? addDays(sheet, daysInWeek * by) : addMonths(sheet, by),
    [isWeek],
  );
  const goesToday = useRef(false);
  const show = (to: string, by: number) => {
    showCalendarAt(to, today, isWeek && isFew ? addDays(first, daysInWeek * by) : null);
    const opened = lastOf(places.place.get().trail).id;
    if (isIsoDate(opened)) places.turnTo(to, opened);
  };
  const turning = useTurning(
    at,
    (by) => {
      const next = goesToday.current ? today : turned(isWeek ? day : at, by);
      goesToday.current = false;
      show(!isWeek && next === firstOf(today) ? today : next, by);
    },
    { byTouch: true },
  );
  const hasToday = (sheet: string) =>
    isWeek ? sheet <= today && today < addDays(sheet, count) : sheet === firstOf(today);
  const goToday = () => {
    const by = [-1, 1].find((each) => hasToday(turned(at, each)));
    goesToday.current = by !== undefined;
    if (by) turning.turn(by);
    else show(today, 0);
  };
  const turn = (by: number) => {
    editor.stop();
    turning.turn(by);
  };
  const paper = useMemo(
    () => new Paper("calendar", "calendar", { day: today, around: shows }),
    [today, shows],
  );
  useEffect(() => () => editor.left(paper), [editor, paper]);
  useFollowsNamed(paper, today);
  const carrying = useCarrying(paper, turning.view, turning.drop);
  const [showsBefore, setShowsBefore] = useState(false);
  const showBefore = useCallback(() => setShowsBefore(true), []);
  const scrolled = useRef<ScrolledHours>({ at: null, weeks: new Set() }).current;
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const toggleEvent = useCallback((place: string) => {
    setOpenEvent((now) => (now === place ? null : place));
  }, []);
  const ofSheet = { paper, carrying, openEvent, onOpenEvent: toggleEvent };
  const sheets = useAround(at, turned);
  const middle = isWeek ? addDays(first, Math.floor(count / 2)) : at;
  return (
    <Whole
      head={
        <Head
          month={middle}
          isShort={isFew}
          onTurn={turn}
          onToday={hasToday(at) ? null : goToday}
          words={isWeek ? weekWords : monthWords}
        />
      }
    >
      <Sheets turning={turning} ids={sheets} at={at} isStill>
        {(id, isShown) =>
          isWeek ? (
            <Week
              {...ofSheet}
              first={id}
              count={count}
              isShown={isShown}
              isTight={isBeside || isNarrow}
              showsBefore={showsBefore}
              onShowBefore={showBefore}
              scrolled={scrolled}
            />
          ) : isFew ? (
            <SmallMonth month={id} isShown={isShown} carrying={carrying} />
          ) : (
            <WideMonth {...ofSheet} month={id} isShown={isShown} />
          )
        }
      </Sheets>
      <OpenedEvent place={openEvent} onClose={() => setOpenEvent(null)} />
    </Whole>
  );
}

/** Says what the event from another Google calendar is whose place is `place`, or nothing for null
 *  or once it's gone. */
export function OpenedEvent({ place, onClose }: { place: string | null; onClose: () => void }) {
  const clock = useClock();
  const event = useView((view) => (place === null ? null : eventCardOf(view, clock, place)));
  return event ? <EventCard event={event} onClose={onClose} /> : null;
}

const daysInWeek = 7;

const weekWords = { before: "The week before", after: "The week after" };
const monthWords = { before: "The month before", after: "The month after" };

function useFollowsNamed(paper: Paper, today: string) {
  const editor = useEditor();
  const named = useRead(editor.on, (on) => (on?.paper === paper ? on.id : null));
  const day = useView((view) => view.item(named ?? "")?.when?.starts.slice(0, 10) ?? null);
  useEffect(() => {
    if (day !== null) showCalendarAt(day, today, calendarAt.get().from);
  }, [day, today]);
}

function Whole({ head, children }: { head: ReactNode; children: ReactNode }) {
  const parts = use(PagePartsContext);
  const fading = useFading();
  const fadingPaint = useFading();
  const behind = useCallback(
    (view: HostInstance | null) => {
      parts.paint = view && elementOf(view);
      return fadingPaint(view);
    },
    [parts, fadingPaint],
  );
  return (
    <View
      ref={(view) => {
        parts.moved = view && elementOf(view);
      }}
      style={StyleSheet.absoluteFill}
    >
      <TopOfPage {...paint} />
      <View
        ref={(view) => {
          parts.scroll = view && elementOf(view);
        }}
        style={StyleSheet.absoluteFill}
      >
        <View style={places.all}>
          <View ref={behind} style={[places.behind, fromCorner]}>
            <PlacePaint {...paint} />
          </View>
          {head}
          <View ref={fading} style={places.rest}>
            {children}
          </View>
        </View>
      </View>
    </View>
  );
}

function Head({
  month,
  isShort,
  onTurn,
  onToday,
  words,
}: {
  month: string;
  isShort: boolean;
  onTurn: (by: number) => void;
  onToday: (() => void) | null;
  words: { before: string; after: string };
}) {
  const { today } = useClock();
  const parts = use(PagePartsContext);
  const fading = useFading();
  const styles = useStyles();
  const { name, beside } = monthName(month, today);
  return (
    <View style={styles.head}>
      <View style={styles.month}>
        <View
          ref={(view) => {
            parts.title.name = view && elementOf(view);
            parts.heading = parts.title.name;
          }}
          role="heading"
          aria-level={1}
          tabIndex={-1}
          style={[styles.title, fromCorner]}
        >
          <Words kind="placeTitle">{isShort ? name.slice(0, 3) : name}</Words>
        </View>
        {beside ? (
          <Words kind={isShort ? "detail" : "besideTitle"} style={isShort && styles.under}>
            {beside}
          </Words>
        ) : null}
      </View>
      <View ref={fading} style={[styles.tools, isShort && styles.snug]}>
        <TurnButtons {...words} onTurn={onTurn} onToday={onToday} isSnug={isShort} />
        <ShowsWhat isSnug={isShort} />
      </View>
    </View>
  );
}

function ShowsWhat({ isSnug }: { isSnug: boolean }) {
  const shows = useStore(calendarShows);
  return (
    <Chooser
      name="View"
      choices={[
        { choice: "week", says: "Week" },
        { choice: "month", says: "Month" },
      ]}
      chosen={shows}
      isSnug={isSnug}
      onChoose={(choice) => calendarShows.set(choice)}
    />
  );
}

const paint = { seed: "cal", hue: "calendar" } as const;

const places = StyleSheet.create({
  all: { flex: 1, minHeight: 0 },
  behind: { ...StyleSheet.absoluteFill, pointerEvents: "none" },
  rest: { flex: 1, minHeight: 0 },
});

const useStyles = stylesFrom(({ grow, spacing }) => ({
  head: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    paddingTop: grow(30),
    paddingBottom: grow(22),
    paddingLeft: grow(28),
    paddingRight: spacing.edge,
  },
  month: { flexDirection: "row", alignItems: "baseline", gap: spacing.beside },
  title: { outlineWidth: 0 },
  under: { position: "absolute", left: grow(2), top: "100%" },
  tools: {
    maxWidth: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: spacing.heading,
    marginLeft: "auto",
    marginTop: grow(2),
    marginBottom: grow(-6),
  },
  snug: { gap: spacing.close },
}));
