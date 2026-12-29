import {
  addDays,
  type DatedItem,
  datesBetween,
  dayOf,
  holdsOn,
  lastDayOf,
  lasting,
  lengthOf,
  putOn,
  shownIn,
  usualLength,
  writtenAs,
} from "@foyer/shared";
import {
  memo,
  type RefObject,
  use,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type GestureResponderEvent,
  type HostInstance,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { OutsideArrow, SpaceTab, UnfoldMark } from "../design/marks";
import { elementOf, MovedView } from "../design/moved-view";
import { afterMoves } from "../design/stillness";
import { type Turning, useAround, useTurning } from "../design/turning";
import { clipped, keepsCaret, opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { covered } from "../frame/covered";
import { useFrame } from "../frame/frame-context";
import { PagePartsContext } from "../frame/parts";
import type { Places } from "../frame/places";
import { pressedAt } from "../frame/press-point";
import { TurnButtons, TurningPage } from "../frame/turning-page";
import { calendarAt, calendarShows, showCalendarAt, showMonthOf } from "../household/calendar-at";
import { clock, useClock } from "../household/clock";
import { dayTitle } from "../household/date-words";
import { useHousehold, useRead, useView } from "../household/household-context";
import { moveOnCalendar } from "../household/moving";
import type { Clock, HouseholdView } from "../household/view";
import { CaretInSight } from "../writing/caret-in-sight";
import { AddsHere, DatedRows, useDatedRows } from "../writing/dated-rows";
import { useEditor } from "../writing/editor-context";
import { Paper } from "../writing/paper";
import { BlockOf, EventBlock, HeldBlock, liesOn, useBlockParts, whileHeld } from "./block";
import {
  type DayFacts,
  dayFacts,
  type EventNameFacts,
  hoursWords,
  type NameFacts,
  tasksOfToday,
  todayFacts,
} from "./day-facts";
import { startAt, step } from "./day-layout";
import { EventCard } from "./event-card";
import { heldOnDays, lookOfHeld } from "./held-on-days";
import { type Ground, type Held, Holding } from "./holding";
import { HeldHere } from "./hours-of-days";
import { isOnlyCounted } from "./named-on-days";
import { NowLine } from "./now-line";
import { useToneUntilOver } from "./tone-until-over";

/** A day of the calendar: how many tasks it has, what's named above its hours, and what's at each of
 *  them. A swipe or an arrow turns to the day before or after. */
export function DayPage({ day: opened }: { day: string }) {
  const day = useDeferredValue(opened);
  const { today } = useClock();
  const { places } = useFrame();
  const [unfolded, setUnfolded] = useState(false);
  const turning = useTurning(day, (by) => places.turnTo(addDays(day, by), day), {
    past: 0.15,
  });
  const days = useAround(day, addDays);
  const ground = useRef<{ hours: HTMLElement | null; firstHour: number }>({
    hours: null,
    firstHour: 0,
  }).current;
  const holding = useHoldingOverDay(day, ground, turning, {
    turn: turning.turn,
    showsTasks: unfolded,
  });
  useLayoutEffect(() => turnCalendarOnceOpen(day, places), [day, places]);
  const goToday = () => {
    const by = [-1, 1].find((each) => addDays(day, each) === today);
    if (by) turning.turn(by);
    else places.turnTo(today, day);
  };
  return (
    <TurningPage
      seed="cal"
      hue="calendar"
      at={day}
      sheets={days.map((id) => ({
        id,
        name: dayTitle(id),
        ...(id === today ? { beside: "Today" } : {}),
      }))}
      turning={turning}
      buttons={
        <TurnButtons
          before="The day before"
          after="The day after"
          onTurn={turning.turn}
          onToday={day === today ? null : goToday}
        />
      }
      over={<HeldOverDay holding={holding} />}
    >
      {(id, isShown) => (
        <Day
          day={id}
          unfolded={unfolded}
          onUnfold={setUnfolded}
          isShown={isShown}
          holding={holding}
          ground={ground}
        />
      )}
    </TurningPage>
  );
}

function turnCalendarOnceOpen(day: string, places: Places): () => void {
  let isOpen = false;
  let drop = () => {};
  const look = () => {
    if (places.isShown(day) === isOpen) return;
    isOpen = !isOpen;
    drop();
    drop = isOpen ? afterMoves(() => turnCalendarTo(day)) : () => {};
  };
  look();
  const stop = places.place.follow(look);
  return () => {
    stop();
    drop();
  };
}

function turnCalendarTo(day: string) {
  const { today } = clock.get();
  if (calendarShows.get() === "week") showCalendarAt(day, today, calendarAt.get().from);
  else showMonthOf(day, today);
}

/** Where the shown day has its hours, and the first of them. */
export type GroundOfDay = { hours: HTMLElement | null; firstHour: number };

/** What someone holds over the hours of a day that `turning` moves aside. At the edges of the screen
 *  it goes on to other days by `turn`, or stays on this one for null. `showsTasks` says whether the
 *  day's tasks are unfolded, and `onMoved` hears of what got another time. */
export function useHoldingOverDay(
  day: string,
  of: GroundOfDay,
  turning: Turning,
  {
    turn,
    showsTasks,
    onMoved,
  }: {
    turn: Turning["turn"] | null;
    showsTasks: boolean;
    onMoved?: (held: Held) => void;
  },
): Holding {
  const household = useHousehold();
  const editor = useEditor();
  const parts = use(PagePartsContext);
  const design = useDesign();
  const now = { day, turning, design, showsTasks, onMoved };
  const latest = useRef(now);
  latest.current = now;
  const holding = useMemo(() => {
    const ground = (): Ground | null => {
      const { day, turning, design } = latest.current;
      const { hours, firstHour } = of;
      const window = turning.view.current && elementOf(turning.view.current);
      if (!hours || !window || !parts.scroll) return null;
      return {
        day,
        firstHour,
        hourTall: design.sizes.hour,
        hours,
        window,
        scroll: parts.scroll,
        under: {
          top: design.edges.top + design.sizes.bar,
          bottom: Math.max(covered.get(), design.edges.bottom),
        },
      };
    };
    return new Holding({
      ground,
      turn,
      lifted: () => {
        editor.stop();
        latest.current.turning.drop();
      },
      dropped: (held) => {
        const when = whenHeld(held, clock.get().timeZone);
        const item = household.view.get().item(held.id);
        if (!item || !when) return;
        const isInSight = () => latest.current.showsTasks || !isOnlyCounted(item, when);
        moveOnCalendar(household, editor, held, when, { isInSight, ends: held.sized });
        latest.current.onMoved?.(held);
      },
    });
  }, [household, editor, parts, of, turn]);
  const { view } = turning;
  useLayoutEffect(
    () => (view.current ? holding.guard(elementOf(view.current)) : undefined),
    [holding, view],
  );
  return holding;
}

function whenHeld({ when, from, day, at, minutes, on, sized }: Held, timeZone: string) {
  if (sized) return writtenAs(when, lasting(shownIn(when, timeZone), minutes), timeZone);
  if (at === null && on === null && day === from) return null;
  return putOn(when, { day, at, timeZone });
}

const farthest = 100_000;
const asFar = { translateY: { at: [-farthest, farthest], is: [-farthest, farthest] } };

/** What someone holds over a day, at the hour it would go to. */
export function HeldOverDay({ holding }: { holding: Holding }) {
  const styles = useStyles();
  return (
    <MovedView motion={holding.top} look={asFar} style={styles.over}>
      <HeldOne holding={holding} />
    </MovedView>
  );
}

function HeldOne({ holding }: { holding: Holding }) {
  const held = useRead(holding.held, (now) => now);
  if (!held) return null;
  const { at, minutes, on, day, from, name, hue, sized } = held;
  const stays = on !== null && at === on.at && day === from;
  return (
    <HeldBlock
      name={name || "No name"}
      hue={hue}
      minutes={at === null ? step : minutes}
      hours={at !== null ? hoursWords(at, minutes) : on ? "Without a time" : ""}
      sized={sized}
      {...(stays ? { lies: on.lies } : {})}
    />
  );
}

/** What a day has: how many tasks, which unfold, what's named above its hours, and those. */
export const Day = memo(function Day({
  day,
  unfolded,
  onUnfold,
  isShown,
  isTodayPage = false,
  holding,
  ground,
}: {
  day: string;
  unfolded: boolean;
  onUnfold: (unfolded: boolean) => void;
  isShown: boolean;
  /** Whether it's on the page of Today, in place of its list. Late tasks are among those to do there,
   *  which fold away while one is held. */
  isTodayPage?: boolean;
  holding: Holding;
  ground: GroundOfDay;
}) {
  const now = useClock();
  const editor = useEditor();
  const parts = use(PagePartsContext);
  const styles = useStyles();
  const [paper] = useState(() => {
    const id = isTodayPage ? "today" : day;
    return new Paper(id, id, { day });
  });
  const facts = useView(
    useCallback(
      ({ asPlanned }: HouseholdView) =>
        isTodayPage ? todayFacts(asPlanned, now) : dayFacts(asPlanned, now, day),
      [isTodayPage, now, day],
    ),
  );
  const { firstHour } = facts;
  const grid = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    if (!(isShown || isTodayPage) || !grid.current) return;
    Object.assign(ground, { hours: elementOf(grid.current), firstHour });
  }, [isShown, isTodayPage, ground, firstHour]);
  const isAdding = useRead(editor.on, (on) => on?.paper === paper && !editor.isAtHour(on.id));
  useEffect(() => {
    if (isAdding) onUnfold(true);
  }, [isAdding, onUnfold]);
  const shows = unfolded || isAdding;
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const openCard = useCallback(
    (place: string) => {
      editor.stop();
      setOpenEvent(place);
    },
    [editor],
  );
  useEffect(() => {
    if (!isShown) setOpenEvent(null);
  }, [isShown]);
  const event = [...facts.names, ...facts.hours]
    .filter((each) => "calendar" in each)
    .find(({ place }) => place === openEvent);
  return (
    <View style={styles.day}>
      {facts.tasks > 0 || shows ? (
        <Pressable
          role="button"
          aria-expanded={shows}
          {...keepsCaret}
          onPress={() => onUnfold(!shows)}
          style={styles.toDo}
        >
          <Words kind="tool">{facts.toDo > 0 ? `${facts.toDo} to do` : "Nothing to do"}</Words>
          <UnfoldMark unfolded={shows} />
        </Pressable>
      ) : null}
      <View style={styles.names}>
        {facts.names.map((name) =>
          "calendar" in name ? (
            <EventName
              key={name.place}
              name={name}
              isOpen={name.place === openEvent}
              onOpen={openCard}
            />
          ) : (
            <Name key={name.place} name={name} />
          ),
        )}
      </View>
      {shows ? <Tasks paper={paper} day={day} isTodayPage={isTodayPage} holding={holding} /> : null}
      <Hours
        grid={grid}
        paper={paper}
        day={day}
        facts={facts}
        holding={holding}
        openEvent={openEvent}
        onOpenEvent={openCard}
      />
      {isShown && event ? <EventCard event={event} onClose={() => setOpenEvent(null)} /> : null}
      {isShown ? <AddsHere paper={paper} /> : null}
      <CaretInSight paper={paper} parts={parts} />
    </View>
  );
});

function Tasks({
  paper,
  day,
  isTodayPage,
  holding,
}: {
  paper: Paper;
  day: string;
  isTodayPage: boolean;
  holding: Holding;
}) {
  const parts = use(PagePartsContext);
  const editor = useEditor();
  const household = useHousehold();
  const styles = useStyles();
  const read = useCallback(
    (view: HouseholdView, now: Clock): DatedItem[] =>
      isTodayPage ? tasksOfToday(view, now) : holdsOn(datesBetween(view, now, day, day), day).tasks,
    [isTodayPage, day],
  );
  const rows = useDatedRows(paper, read);
  const heldPlace = useRead(holding.held, (held) =>
    held?.on === null && held.from === day ? held.place : null,
  );
  useLayoutEffect(() => {
    const row = heldPlace === null ? null : parts.rows.get(heldPlace)?.row;
    if (!row) return;
    row.style.opacity = String(whileHeld);
    return () => {
      row.style.removeProperty("opacity");
    };
  }, [parts, heldPlace]);
  const pressed = (event: PointerEvent, on: Node) => {
    const row = rows.find(({ place }) => parts.rows.get(place)?.row?.contains(on));
    if (!row?.when || editor.on.get()?.id === row.id) return;
    const { id, place, occurrence, when, name, hue } = row;
    const shown = shownIn(when, clock.get().timeZone);
    const isBill = household.view.get().item(id)?.budget !== undefined;
    const isTimeless = isBill || lastDayOf(shown) !== dayOf(shown.starts);
    const isPaid = isBill && row.tickedBy !== null;
    if (isPaid || (isTimeless && isTodayPage)) return;
    const minutes = lengthOf(shown) ?? usualLength;
    const held = { id, place, occurrence, when, name, hue, minutes, on: null, isTimeless };
    holding.press(event, held, false);
  };
  return (
    <View
      onPointerDown={({ nativeEvent, target }) =>
        pressed(nativeEvent as unknown as PointerEvent, elementOf(target as HostInstance))
      }
      style={isTodayPage && heldPlace !== null && [styles.folded, clipped]}
    >
      <DatedRows paper={paper} rows={rows} />
    </View>
  );
}

function Name({
  name: { id, place, name, hue, which, isToCome, overAt, spoken, tickedBy },
}: {
  name: NameFacts;
}) {
  const { open: openPage, prepare } = useFrame();
  const styles = useStyles();
  const parts = useBlockParts(id, place);
  const tone = useToneUntilOver(overAt, isToCome || tickedBy !== null ? "label" : "strong");
  const open = () => openPage(id, "listed", place);
  return (
    <View ref={parts.row}>
      <Pressable
        ref={parts.opens}
        role="link"
        aria-label={spoken}
        onPressIn={() => prepare(id, "listed")}
        onPress={open}
        {...opensWithEnter(open)}
        style={styles.name}
      >
        <SpaceTab hue={hue} />
        <Words
          ref={parts.name}
          kind="aboveHours"
          numberOfLines={1}
          tone={name === "" ? "faint" : tone}
          style={[styles.words, tickedBy !== null && styles.done]}
        >
          {[name || "No name", which].filter(Boolean).join(", ")}
        </Words>
      </Pressable>
    </View>
  );
}

function EventName({
  name: { place, name, which, spoken, overAt },
  isOpen,
  onOpen,
}: {
  name: EventNameFacts;
  isOpen: boolean;
  onOpen: (place: string) => void;
}) {
  const styles = useStyles();
  const tone = useToneUntilOver(overAt, "strong");
  return (
    <Pressable
      role="button"
      aria-label={spoken}
      aria-expanded={isOpen}
      onPress={() => onOpen(place)}
      style={styles.name}
    >
      <OutsideArrow tone="strong" />
      <Words kind="aboveHours" tone={tone} numberOfLines={1} style={styles.words}>
        {[name || "No name", which].filter(Boolean).join(", ")}
      </Words>
    </Pressable>
  );
}

const hoursInDay = 24;

const Hours = memo(function Hours({
  grid,
  paper,
  day,
  facts: { hours, firstHour },
  holding,
  openEvent,
  onOpenEvent,
}: {
  grid: RefObject<HostInstance | null>;
  paper: Paper;
  day: string;
  facts: DayFacts;
  holding: Holding;
  openEvent: string | null;
  onOpenEvent: (place: string) => void;
}) {
  const editor = useEditor();
  const { today } = useClock();
  const { sizes } = useDesign();
  const styles = useStyles();
  const wasTyping = useRef(false);
  const tall = sizes.hour;
  const heldHere = useRead(holding.held, (held) =>
    held?.from === day
      ? ({ place: held.place, look: held.sized ? "gone" : "pale" } as const)
      : null,
  );
  const heldRow = useRead(heldOnDays, lookOfHeld);
  const away = heldHere ?? heldRow;
  const topOf = (at: number) => (at / 60 - firstHour) * tall + 1;
  const add = (event: GestureResponderEvent) => {
    if (wasTyping.current || !grid.current) return;
    const pressed = pressedAt(event);
    const { top } = elementOf(grid.current).getBoundingClientRect();
    const isPlace = pressed > top;
    const minutes = isPlace ? ((pressed - top) / tall + firstHour) * 60 : usualStart;
    editor.startAt(paper, startAt(minutes), usualLength);
  };
  return (
    <View style={styles.hours}>
      <HourLabels firstHour={firstHour} />
      <View ref={grid} style={[styles.grid, day === today && styles.today]}>
        <HourLines firstHour={firstHour} />
        <Pressable
          role="button"
          aria-label="Add something at an hour"
          onPointerDown={() => {
            wasTyping.current = editor.on.get() !== null;
          }}
          onPress={add}
          style={StyleSheet.absoluteFill}
        />
        {hours.map((block) => {
          const top = topOf(block.at);
          return "calendar" in block ? (
            <EventBlock
              key={block.place}
              block={block}
              top={top}
              lies={liesOn(block.column / block.columns, 1 / block.columns)}
              isOpen={block.place === openEvent}
              onOpen={onOpenEvent}
            />
          ) : (
            <BlockOf
              key={block.place}
              paper={paper}
              block={block}
              top={top}
              lies={liesOn(block.column / block.columns, 1 / block.columns)}
              look={away?.place === block.place ? away.look : "whole"}
              holds={holding}
            />
          );
        })}
        <HeldHere day={day} topOf={topOf} />
        {day === today ? <NowLine firstHour={firstHour} /> : null}
      </View>
    </View>
  );
});

const HourLabels = memo(function HourLabels({ firstHour }: { firstHour: number }) {
  const styles = useStyles();
  return (
    <View aria-hidden style={styles.labels}>
      {hoursFrom(firstHour).map((hour) => (
        <Words key={hour} kind="hour" style={styles.label}>
          {`${hour}:00`}
        </Words>
      ))}
    </View>
  );
});

const HourLines = memo(function HourLines({ firstHour }: { firstHour: number }) {
  const styles = useStyles();
  return hoursFrom(firstHour).map((hour) => <View key={hour} style={styles.hour} />);
});

function hoursFrom(first: number): number[] {
  return Array.from({ length: hoursInDay - first }, (_, index) => first + index);
}

const usualStart = 9 * 60;

const useStyles = stylesFrom(({ colours, grow, lines, sizes, spacing }) => ({
  day: { marginTop: grow(-20) },
  toDo: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: grow(4),
    height: sizes.touch,
    paddingHorizontal: spacing.page,
  },
  folded: { height: 0 },
  names: { paddingTop: grow(8), paddingBottom: spacing.names },
  name: {
    flexDirection: "row",
    alignItems: "center",
    gap: grow(5),
    paddingHorizontal: spacing.page,
  },
  words: { flexShrink: 1, minWidth: 0 },
  done: { textDecorationLine: "line-through" },
  hours: {
    flexDirection: "row",
    marginTop: grow(8),
    paddingTop: spacing.close,
    paddingLeft: grow(4),
    paddingRight: spacing.mark,
  },
  labels: { width: grow(52) },
  label: {
    height: sizes.hour,
    marginTop: grow(-6),
    marginBottom: grow(6),
    paddingRight: grow(8),
    textAlign: "right",
  },
  grid: { flex: 1, borderLeftWidth: lines.hair, borderLeftColor: colours.rule },
  today: { backgroundColor: colours.today },
  hour: {
    height: sizes.hour,
    borderTopWidth: lines.hair,
    borderTopColor: colours.rule,
  },
  over: {
    position: "absolute",
    top: 0,
    left: grow(4) + grow(52) + lines.hair,
    right: spacing.mark,
    pointerEvents: "none",
  },
}));
