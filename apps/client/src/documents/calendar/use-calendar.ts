import { addDays, addMonths, isIsoDate } from "@foyer/shared/documents";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Turning, useAround, useTurning } from "../design/turning";
import { useFrame } from "../frame/frame-context";
import { useStore } from "../frame/store";
import { lastOf } from "../frame/trail";
import { calendarAt, firstOf, showCalendarAt } from "../household/calendar-at";
import { useClock } from "../household/clock";
import { useRead, useView } from "../household/household-context";
import { useEditor } from "../writing/editor-context";
import { Paper } from "../writing/paper";
import { useCalendarShows } from "./shows-what";
import { useCarrying } from "./use-carrying";
import type { ScrolledHours, WeekProps } from "./week";
import { daysInWeek, fewDays, shownDays } from "./week-layout";

/** What the calendar shows, a sheet for each week or month, and what someone does on them. */
export type Calendar = {
  isWeek: boolean;
  /** The first day of the sheet that shows, which it goes by, and of all those drawn. */
  at: string;
  sheets: string[];
  /** The day whose month names a sheet. */
  middleOf: (sheet: string) => string;
  turning: Turning;
  /** Turns to the sheet after, or to the one before for -1, and stops what someone types. */
  turn: (by: number) => void;
  /** Goes to today, or null while it shows. */
  goToday: (() => void) | null;
  /** What every sheet takes, and what only a week's does. */
  ofSheet: Pick<WeekProps, "paper" | "carrying" | "openEvent" | "onOpenEvent">;
  ofWeek: Pick<WeekProps, "count" | "showsBefore" | "onShowBefore" | "scrolled">;
  /** The event from another Google calendar whose card is open, by its place. */
  openEvent: string | null;
  closeEvent: () => void;
};

/** Follows what the calendar shows, and turns it to what's before and after. */
export function useCalendar({
  isFew,
  weekTurnsBy = daysInWeek,
  isPhone = false,
}: {
  /** Whether a week shows only a few of its days. */
  isFew: boolean;
  /** How many days a week turns by. */
  weekTurnsBy?: number;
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
      isWeek ? addDays(sheet, weekTurnsBy * by) : addMonths(sheet, by),
    [isWeek, weekTurnsBy],
  );
  const goesToday = useRef(false);
  const show = (to: string, by: number) => {
    showCalendarAt(to, today, isWeek && isFew ? turned(first, by) : null);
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
    { byTouch: isWeek || !isPhone },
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
  const carrying = useCarrying(paper, turning.view, {
    lifted: turning.drop,
    ...(isPhone ? { turn: turning.turn } : {}),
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
    middleOf: (sheet: string) => (isWeek ? addDays(sheet, Math.floor(count / 2)) : sheet),
    turning,
    turn,
    goToday: hasToday(at) ? null : goToday,
    ofSheet: { paper, carrying, openEvent, onOpenEvent: toggleEvent },
    ofWeek: { count, showsBefore, onShowBefore: showBefore, scrolled },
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
