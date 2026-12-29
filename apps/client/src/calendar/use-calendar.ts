import { addDays, addMonths, isIsoDate } from "@foyer/shared";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useWindowDimensions } from "react-native";
import { useDesign } from "../design/design";
import { type Turning, useAround, useTurning } from "../design/turning";
import { type Stepping, useSteps } from "../design/use-steps";
import { useFrame } from "../frame/frame-context";
import { Store, useStore } from "../frame/store";
import { lastOf } from "../frame/trail";
import { calendarAt, firstOf, showCalendarAt } from "../household/calendar-at";
import { useClock } from "../household/clock";
import { useRead, useView } from "../household/household-context";
import { useEditor } from "../writing/editor-context";
import { Paper } from "../writing/paper";
import { dayWide } from "./heading-room";
import { useCalendarShows } from "./shows-what";
import { useCarrying } from "./use-carrying";
import type { ScrolledHours, WeekProps } from "./week";
import { dayAt, daysInWeek, fewDays, placeOfDay, shownDays } from "./week-layout";

/** What the calendar shows, a sheet for each week or month, and what someone does on them. */
export type Calendar = {
  isWeek: boolean;
  /** The first day of the sheet that shows, which it goes by, and of all those drawn. */
  at: string;
  sheets: string[];
  /** The day whose month names a sheet. */
  middleOf: (sheet: string) => string;
  turning: Turning;
  /** The month it's on its way to, from when that's clear until it shows, or null while it stays. */
  goingTo: Store<string | null>;
  /** What moves a phone's week, which goes by days in place of sheets. */
  stepping: Stepping;
  /** Turns to the sheet after, or to the one before for -1, and stops what someone types. */
  turn: (by: number) => void;
  /** Goes to today, or null while it shows. */
  goToday: (() => void) | null;
  /** What every sheet takes, what only a week's does, and what a phone's week does. */
  ofSheet: Pick<WeekProps, "paper" | "carrying" | "openEvent" | "onOpenEvent">;
  ofWeek: Pick<WeekProps, "count" | "showsBefore" | "onShowBefore" | "scrolled">;
  ofPhoneWeek: Pick<WeekProps, "showsBefore" | "onShowBefore" | "scrolled">;
  /** The event from another Google calendar whose card is open, by its place. */
  openEvent: string | null;
  closeEvent: () => void;
};

/** Follows what the calendar shows, and turns it to what's before and after. */
export function useCalendar({
  isFew,
  isPhone = false,
}: {
  /** Whether a week shows only a few of its days. */
  isFew: boolean;
  /** Whether it fills a phone, where something held at the screen's edge goes on past it. */
  isPhone?: boolean;
}): Calendar {
  const { today } = useClock();
  const { places } = useFrame();
  const editor = useEditor();
  const shows = useCalendarShows();
  const isWeek = shows === "week";
  const shownAt = useDeferredValue(useStore(calendarAt));
  const { from } = shownAt;
  const day = shownAt.day ?? today;
  const [first = day] = shownDays(day, from, isFew);
  useLayoutEffect(() => {
    if (!isWeek || !isFew || from === first || calendarAt.get() !== shownAt) return;
    calendarAt.set({ ...shownAt, from: first });
  }, [isWeek, isFew, from, first, shownAt]);
  const at = isWeek ? first : firstOf(day);
  const count = isFew ? fewDays : daysInWeek;
  const turned = useCallback(
    (sheet: string, by: number) =>
      isWeek ? addDays(sheet, daysInWeek * by) : addMonths(sheet, by),
    [isWeek],
  );
  const middleOf = (sheet: string) => (isWeek ? addDays(sheet, Math.floor(count / 2)) : sheet);
  const goesByDays = isPhone && isWeek;
  const { width } = useWindowDimensions();
  const stepping = useSteps(
    placeOfDay(first),
    (place) => {
      const settled = dayAt(place);
      showCalendarAt(middleOf(settled), today, settled);
    },
    { wide: dayWide(useDesign(), width, fewDays), most: fewDays },
  );
  const [goingTo] = useState(() => new Store<string | null>(null));
  // biome-ignore lint/correctness/useExhaustiveDependencies: it got there once another one shows.
  useLayoutEffect(() => goingTo.set(null), [goingTo, at]);
  const goesToday = useRef(false);
  const nextOf = (by: number) => (goesToday.current ? today : turned(isWeek ? day : at, by));
  const show = (to: string, by: number) => {
    showCalendarAt(to, today, isWeek && isFew ? turned(first, by) : null);
    const opened = lastOf(places.place.get().trail).id;
    if (isIsoDate(opened)) places.turnTo(to, opened);
  };
  const turning = useTurning(
    at,
    (by) => {
      const next = nextOf(by);
      goesToday.current = false;
      show(!isWeek && next === firstOf(today) ? today : next, by);
    },
    {
      byTouch: isWeek || !isPhone,
      onTurning: (by) => {
        if (!isWeek) goingTo.set(firstOf(nextOf(by)));
      },
    },
  );
  const moving = goesByDays ? stepping : turning;
  const hasToday = (sheet: string) =>
    isWeek ? sheet <= today && today < addDays(sheet, count) : sheet === firstOf(today);
  const goToday = () => {
    if (goesByDays) return stepping.steps.goTo(placeOfDay(today) - Math.floor(fewDays / 2));
    const by = [-1, 1].find((each) => hasToday(turned(at, each)));
    goesToday.current = by !== undefined;
    if (by) turning.turn(by);
    else show(today, 0);
  };
  const turn = (by: number) => {
    editor.stop();
    moving.turn(by);
  };
  const paper = useMemo(
    () => new Paper("calendar", "calendar", { day: today, around: shows }),
    [today, shows],
  );
  useEffect(() => () => editor.left(paper), [editor, paper]);
  useFollowsNamed(paper, today);
  const carrying = useCarrying(paper, moving.view, {
    lifted: moving.drop,
    ...(isPhone ? { turn: moving.turn } : {}),
  });
  const [showsBefore, setShowsBefore] = useState(false);
  const showBefore = useCallback(() => setShowsBefore(true), []);
  const scrolled = useRef<ScrolledHours>({ at: null, weeks: new Set() }).current;
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const toggleEvent = useCallback((place: string) => {
    setOpenEvent((now) => (now === place ? null : place));
  }, []);
  return {
    isWeek,
    at,
    sheets: useAround(at, turned),
    middleOf,
    turning,
    goingTo,
    stepping,
    turn,
    goToday: hasToday(at) ? null : goToday,
    ofSheet: { paper, carrying, openEvent, onOpenEvent: toggleEvent },
    ofWeek: { count, showsBefore, onShowBefore: showBefore, scrolled },
    ofPhoneWeek: { showsBefore, onShowBefore: showBefore, scrolled },
    openEvent,
    closeEvent: () => setOpenEvent(null),
  };
}

function useFollowsNamed(paper: Paper, today: string) {
  const editor = useEditor();
  const named = useRead(editor.on, (on) => (on?.paper === paper ? on.id : null));
  const day = useView((view) => view.item(named ?? "")?.when?.starts.slice(0, 10) ?? null);
  useEffect(() => {
    if (day !== null) showCalendarAt(day, today, calendarAt.get().from);
  }, [day, today]);
}
