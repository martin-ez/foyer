import { usualLength } from "@foyer/shared";
import { memo, useLayoutEffect, useRef } from "react";
import {
  type GestureResponderEvent,
  type HostInstance,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { elementOf } from "../design/moved-view";
import { opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { pressedAt } from "../frame/press-point";
import { useClock } from "../household/clock";
import { longDayWords } from "../household/date-words";
import { isSame, useRead, useView } from "../household/household-context";
import { hueOf } from "../household/item-facts";
import { useEditor } from "../writing/editor-context";
import type { Paper } from "../writing/paper";
import { BlockOf, EventBlock, HeldBlock, liesOn } from "./block";
import type { Carrying } from "./carrying";
import { type DaysFacts, hoursWords } from "./day-facts";
import { addGround, type Within } from "./day-grounds";
import { startAt } from "./day-layout";
import { besideDays } from "./heading-room";
import { heldAtHour, heldOnDays, lookOfHeld } from "./held-on-days";
import { NowLine } from "./now-line";
import { acrossDay } from "./week-layout";

type Day = DaysFacts["days"][number];

type HoursProps = {
  paper: Paper;
  firstHour: number;
  /** Whether what starts well apart overlaps, for more of its name to be in sight. */
  isTight?: boolean;
  /** Whether it's on the screen, and not beside what is. */
  isShown?: boolean;
  /** Whether the hours of today have a shade, to tell them from those of other days. */
  hasShade?: boolean;
  carrying: Carrying;
  /** What scrolls the hours. */
  scroller: { readonly current: HTMLElement | null };
  openEvent: string | null;
  onOpenEvent: (place: string) => void;
};

/** How many hours a day has. */
export const hoursInDay = 24;

/** The hours of days side by side, from `firstHour` on, with what's at each of them. What's there
 *  can be held, and pressing where there's nothing, or drawing over it, starts something new. */
export const HoursOfDays = memo(function HoursOfDays({
  days,
  ...rest
}: HoursProps & { days: readonly Day[] }) {
  const { firstHour } = rest;
  const styles = useStyles();
  return (
    <View style={styles.hours}>
      <View style={styles.labels}>
        <HourLabels firstHour={firstHour} />
      </View>
      <View style={styles.days}>
        <HourLines firstHour={firstHour} />
        {days.map((day) => (
          <HoursOfDay key={day.day} {...rest} facts={day} />
        ))}
      </View>
    </View>
  );
}, isSame);

/** Which hours lie beside those of days, from `firstHour` on. */
export const HourLabels = memo(function HourLabels({ firstHour }: { firstHour: number }) {
  const styles = useStyles();
  return (
    <View aria-hidden>
      {hoursFrom(firstHour).map((hour) => (
        <Words key={hour} kind="hour" style={styles.label}>
          {`${hour}:00`}
        </Words>
      ))}
    </View>
  );
});

/** The lines across days that say where each hour starts, from `firstHour` on. */
export const HourLines = memo(function HourLines({ firstHour }: { firstHour: number }) {
  const styles = useStyles();
  return (
    <View aria-hidden style={StyleSheet.absoluteFill}>
      {hoursFrom(firstHour).map((hour) => (
        <View key={hour} style={styles.hour} />
      ))}
    </View>
  );
});

function hoursFrom(first: number): number[] {
  return Array.from({ length: hoursInDay - first }, (_, index) => first + index);
}

/** The hours of one day, which has its view's whole height. */
export const HoursOfDay = memo(function HoursOfDay({
  paper,
  facts: { day, hours },
  firstHour,
  isTight = false,
  isShown = true,
  hasShade = false,
  carrying,
  scroller,
  openEvent,
  onOpenEvent,
  within,
}: HoursProps & { facts: Day; within?: Within }) {
  const editor = useEditor();
  const { today } = useClock();
  const { sizes } = useDesign();
  const { open: openPage } = useFrame();
  const styles = useStyles();
  const view = useRef<HostInstance>(null);
  const hourTall = sizes.hour;
  useLayoutEffect(() => {
    if (!isShown || !view.current) return;
    const element = elementOf(view.current);
    const scroll = () => scroller.current;
    return addGround({ over: "hours", day, element, firstHour, hourTall, scroll, within });
  }, [isShown, day, firstHour, hourTall, scroller, within]);
  const { shown, more } = acrossDay(hours, isTight);
  const topOf = (at: number) => (at / 60 - firstHour) * hourTall + 1;
  const add = (event: GestureResponderEvent) => {
    if (carrying.onlyStopped || !view.current) return;
    const pressed = pressedAt(event);
    const { top } = elementOf(view.current).getBoundingClientRect();
    const isPlace = pressed > Math.max(0, top);
    const minutes = isPlace ? ((pressed - top) / hourTall + firstHour) * 60 : usualStart;
    editor.startAt(paper, startAt(minutes), usualLength, day);
  };
  const openDay = () => openPage(day, "row");
  const away = useRead(heldOnDays, lookOfHeld);
  return (
    <View ref={view} style={[styles.day, hasShade && day === today && styles.today]}>
      <Pressable
        role="button"
        aria-label={`Add something at an hour of ${longDayWords(day)}`}
        onPointerDown={({ nativeEvent }) => carrying.draw(nativeEvent as unknown as PointerEvent)}
        onPress={add}
        style={StyleSheet.absoluteFill}
      />
      {shown.map((block) =>
        "calendar" in block ? (
          <EventBlock
            key={block.place}
            block={{ ...block, hours: block.starts }}
            top={topOf(block.at)}
            lies={liesOn(block.left, block.width, block.hasRoom ? moreWide : 0)}
            overlaps={block.overlaps}
            from={block.from}
            isOpen={block.place === openEvent}
            onOpen={onOpenEvent}
          />
        ) : (
          <BlockOf
            key={block.place}
            paper={paper}
            block={{ ...block, hours: block.starts }}
            top={topOf(block.at)}
            lies={liesOn(block.left, block.width, block.hasRoom ? moreWide : 0)}
            overlaps={block.overlaps}
            look={away?.place === block.place ? away.look : "whole"}
            holds={carrying}
          />
        ),
      )}
      {more.map(({ at, count }) => (
        <Pressable
          key={at}
          role="link"
          aria-label={`${count} more, on ${longDayWords(day)}`}
          onPress={openDay}
          {...opensWithEnter(openDay)}
          style={[styles.more, { top: topOf(at) }]}
        >
          <Words kind="hours">{`+${count}`}</Words>
        </Pressable>
      ))}
      <HeldHere day={day} topOf={topOf} />
      {day === today ? <NowLine firstHour={firstHour} /> : null}
    </View>
  );
}, isSame);

/** What someone holds over the hours of a day, at the place it would go to. */
export function HeldHere({ day, topOf }: { day: string; topOf: (at: number) => number }) {
  const held = useRead(heldOnDays, (now) => heldAtHour(now, day));
  const newHue = useView((view) => hueOf(view, view.inbox?.id ?? ""));
  if (!held) return null;
  const { at, minutes, lies, thing, sized } = held;
  return (
    <HeldBlock
      name={thing ? thing.name || "No name" : "New"}
      hue={thing?.hue ?? newHue}
      minutes={minutes}
      hours={hoursWords(at, minutes)}
      top={topOf(at)}
      sized={sized}
      {...(lies ? { lies } : {})}
    />
  );
}

const usualStart = 9 * 60;
const moreWide = 24;

const useStyles = stylesFrom(({ colours, grow, lines, sizes, spacing }) => ({
  hours: { flexDirection: "row", marginTop: spacing.row },
  labels: { width: grow(besideDays) },
  label: {
    height: sizes.hour,
    marginTop: grow(-6),
    marginBottom: grow(6),
    paddingRight: spacing.row,
    textAlign: "right",
    userSelect: "none",
  },
  days: { flex: 1, minWidth: 0, flexDirection: "row" },
  hour: { height: sizes.hour, borderTopWidth: lines.hair, borderTopColor: colours.rule },
  day: { flex: 1, minWidth: 0, borderLeftWidth: lines.hair, borderLeftColor: colours.rule },
  today: { backgroundColor: colours.today },
  more: {
    position: "absolute",
    right: 0,
    width: moreWide,
    height: grow(24),
    alignItems: "center",
    justifyContent: "center",
  },
}));
