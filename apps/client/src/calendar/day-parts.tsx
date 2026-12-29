import { type RefObject, use, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable, StyleSheet, View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import { OutsideArrow, SpaceTab } from "../design/marks";
import { elementOf } from "../design/moved-view";
import { clipped, opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { PagePartsContext, useIsOpened } from "../frame/parts";
import { countWords, longDayWords } from "../household/date-words";
import { useHousehold, useRead } from "../household/household-context";
import { useBlockParts } from "./block";
import type { Carrying } from "./carrying";
import type { EventNameFacts, HourFacts, NameFacts } from "./day-facts";
import { addGround, type Within } from "./day-grounds";
import { goesToDay, heldOnDays, lookOfHeld } from "./held-on-days";
import { addRoom, type Room } from "./named-on-days";
import { useToneUntilOver } from "./tone-until-over";
import { holdableOf } from "./use-carrying";

/** Makes a view the place of a whole day, `over` which something can be held, and whose page opens
 *  from it, with the `room` a day of a month has for more names, and what it's seen `within`. Gives
 *  its ref, and whether its page is open or something held would go there. */
export function useDayPlace(
  day: string,
  over: "heading" | "month",
  isShown: boolean,
  { room, within }: { room?: Room; within?: Within | undefined } = {},
): { view: RefObject<HostInstance | null>; isOpened: boolean; isHot: boolean } {
  const { rows } = use(PagePartsContext);
  const view = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    if (!view.current) return;
    const element = elementOf(view.current);
    const row = { id: day, row: element, opens: element, mark: null, name: null };
    rows.set(day, { ...row, standsApart: true });
    const remove = isShown ? addGround({ over, day, element, within }) : () => {};
    return () => {
      rows.delete(day);
      remove();
    };
  }, [rows, day, over, isShown, within]);
  useLayoutEffect(() => (isShown && room ? addRoom(day, room) : undefined), [day, room, isShown]);
  const isHot = useRead(heldOnDays, (held) => held !== null && goesToDay(held, day));
  return { view, isOpened: useIsOpened(day, day), isHot };
}

/** What opens the list of a day, under all that's in its place. Drawing from it to another day with a
 *  mouse starts something new that lasts all of them. */
export function OpensDay({
  day,
  isToday,
  events,
  toDo,
  carrying,
}: {
  day: string;
  isToday: boolean;
  /** How many events the day has, and how many tasks are still to do. */
  events: number;
  toDo: number;
  carrying: Carrying;
}) {
  const { open: openPage, prepare } = useFrame();
  const open = () => openPage(day, "row");
  const says = [
    longDayWords(day),
    isToday ? "today" : "",
    countWords(events, "event"),
    toDo > 0 ? `${toDo} to do` : "",
  ];
  return (
    <Pressable
      role="link"
      aria-label={says.filter(Boolean).join(", ")}
      onPointerDown={({ nativeEvent }) => carrying.draw(nativeEvent as unknown as PointerEvent)}
      onPressIn={() => prepare(day, "row")}
      onPress={open}
      {...opensWithEnter(open)}
      style={StyleSheet.absoluteFill}
    />
  );
}

/** Something in the place of a whole day: by its name, or `at` an hour, with a dot. A tap opens its
 *  page, and held, it goes to another day. */
export function OwnInDay({
  thing,
  isTimed = false,
  carrying,
}: {
  thing: NameFacts | HourFacts;
  isTimed?: boolean;
  carrying: Carrying;
}) {
  const { id, place, name, hue, isToCome, overAt, tickedBy, spoken } = thing;
  const household = useHousehold();
  const { open: openPage, prepare } = useFrame();
  const { colours } = useDesign();
  const styles = useStyles();
  const parts = useBlockParts(id, place);
  const isOpened = useIsOpened(id, place);
  const isAway = useRead(heldOnDays, (held) => lookOfHeld(held)?.place === place);
  const open = () => openPage(id, "listed", place);
  const press = (event: PointerEvent) => {
    const on = "at" in thing ? { at: thing.at, lies: wholeDay } : null;
    const minutes = "minutes" in thing ? thing.minutes : wholeHour;
    const held = holdableOf(household, thing, { on, minutes });
    if (held) carrying.press(event, held, false);
  };
  const isDone = tickedBy !== null;
  const tone = useToneUntilOver(overAt, isTimed && !isDone ? "ink" : "label");
  return (
    <View
      ref={parts.row}
      onPointerDown={({ nativeEvent }) => press(nativeEvent as unknown as PointerEvent)}
      style={[
        styles.thing,
        clipped,
        isOpened && { backgroundColor: colours.hues[hue].clicked },
        isToCome && styles.toCome,
        isAway && styles.away,
      ]}
    >
      <Pressable
        ref={parts.opens}
        role="link"
        aria-label={spoken}
        onPressIn={() => prepare(id, "listed")}
        onPress={open}
        {...opensWithEnter(open)}
        style={StyleSheet.absoluteFill}
      />
      <MarkOf hue={hue} isTimed={isTimed} />
      <Words
        ref={parts.name}
        kind="inDay"
        tone={name === "" ? "faint" : tone}
        numberOfLines={1}
        style={[styles.name, isDone && styles.done]}
      >
        {name || "No name"}
      </Words>
    </View>
  );
}

/** An event from another Google calendar in the place of a whole day. A tap opens its card. */
export function EventInDay({
  event: { place, name, spoken, overAt },
  isOpen,
  onOpen,
}: {
  event: Pick<EventNameFacts, "place" | "name" | "spoken" | "overAt">;
  isOpen: boolean;
  onOpen: (place: string) => void;
}) {
  const { colours } = useDesign();
  const styles = useStyles();
  const tone = useToneUntilOver(overAt, "label");
  return (
    <Pressable
      role="button"
      aria-label={spoken}
      aria-expanded={isOpen}
      onPress={() => onOpen(place)}
      style={[styles.thing, clipped, isOpen && { backgroundColor: colours.selected }]}
    >
      <OutsideArrow tone="label" />
      <Words kind="onlyShownInDay" tone={tone} numberOfLines={1} style={styles.name}>
        {name || "No name"}
      </Words>
    </Pressable>
  );
}

function MarkOf({ hue, isTimed }: { hue: Hue; isTimed: boolean }) {
  const { colours } = useDesign();
  const styles = useStyles();
  if (!isTimed) return <SpaceTab hue={hue} />;
  return <View style={[styles.dot, { backgroundColor: colours.hues[hue].own }]} />;
}

const wholeHour = 60;

const wholeDay = { left: "0%", right: "0%", marginLeft: 0, marginRight: 0 } as const;

const useStyles = stylesFrom(({ grow, spacing }) => ({
  thing: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.close,
    maxWidth: "100%",
    marginLeft: grow(-4),
    paddingHorizontal: grow(4),
    borderRadius: grow(6),
    userSelect: "none",
    pointerEvents: "auto",
  },
  toCome: { opacity: 0.6 },
  away: { opacity: 0.3 },
  name: { flexShrink: 1, minWidth: 0, pointerEvents: "none" },
  done: { textDecorationLine: "line-through" },
  dot: { width: grow(7), height: grow(7), borderRadius: grow(4), pointerEvents: "none" },
}));
