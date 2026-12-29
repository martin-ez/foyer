import { type DatedItem, datesBetween, holdsOn } from "@foyer/shared";
import { use, useCallback, useLayoutEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Dotted } from "../design/dotted";
import { OutsideArrow, outsideArrow } from "../design/marks";
import { Hatching, onlyShown } from "../design/only-shown";
import { WholeWords } from "../design/whole-words";
import { Words } from "../design/words";
import { PlacePage } from "../frame/paper-page";
import { PagePartsContext } from "../frame/parts";
import { calendarAt, showCalendarAt } from "../household/calendar-at";
import { useClock } from "../household/clock";
import { dayTitle, monthWords } from "../household/date-words";
import { useView } from "../household/household-context";
import type { Clock, HouseholdView } from "../household/view";
import { useHolds } from "../moving/use-holds";
import { CaretInSight } from "../writing/caret-in-sight";
import { DatedRows, useAddsHere, useDatedRows } from "../writing/dated-rows";
import { Paper } from "../writing/paper";
import { OpenedEvent } from "./calendar-page";
import { type EventOfDay, eventsOfDay } from "./day-facts";
import { useToneUntilOver } from "./tone-until-over";

/** A day of the calendar as a list, beside the week or the month it was opened from: what's at an
 *  hour first, and at the end what other Google calendars have that day. */
export function DayListPage({ day }: { day: string }) {
  const clock = useClock();
  const { today } = clock;
  const parts = use(PagePartsContext);
  const styles = useStyles();
  const paper = useMemo(() => new Paper(day, day, { day }), [day]);
  useAddsHere(paper);
  useHolds(paper, parts);
  useLayoutEffect(() => showCalendarAt(day, today, calendarAt.get().from), [day, today]);
  const read = useCallback(
    (view: HouseholdView, now: Clock): DatedItem[] => {
      const { hours, names, tasks } = holdsOn(datesBetween(view, now, day, day), day);
      return [...hours, ...tasks, ...names];
    },
    [day],
  );
  const rows = useDatedRows(paper, read);
  const events = useView((view) => eventsOfDay(view, clock, day));
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const [month = ""] = monthWords(day).split(" ");
  return (
    <PlacePage seed={day} name={dayTitle(day)} hue="calendar" beside={month} wears="nothing">
      <DatedRows paper={paper} rows={rows} />
      {rows.length === 0 && events.length === 0 ? (
        <Words kind="text" tone="label" style={styles.nothing}>
          Nothing on this day
        </Words>
      ) : null}
      {events.length > 0 ? (
        <View style={styles.events}>
          <Words kind="detail">From Google, only to read</Words>
          {events.map((event) => (
            <EventRow
              key={event.place}
              event={event}
              isOpen={event.place === openEvent}
              onOpen={setOpenEvent}
            />
          ))}
        </View>
      ) : null}
      <OpenedEvent place={openEvent} onClose={() => setOpenEvent(null)} />
      <CaretInSight paper={paper} parts={parts} />
    </PlacePage>
  );
}

function EventRow({
  event: { place, name, spoken, says, overAt },
  isOpen,
  onOpen,
}: {
  event: EventOfDay;
  isOpen: boolean;
  onOpen: (place: string) => void;
}) {
  const { grow, lines, spacing } = useDesign();
  const styles = useStyles();
  const tone = useToneUntilOver(overAt, "label");
  const around = 2 * (spacing.beside + lines.hair);
  return (
    <WholeWords
      words={name || "No name"}
      kind="tool"
      isSaid
      aside={around + grow(outsideArrow) + spacing.beside}
    >
      {(shown) => (
        <Pressable
          role="button"
          aria-label={spoken}
          aria-expanded={isOpen}
          onPress={() => onOpen(place)}
          style={styles.event}
        >
          <Hatching />
          <View style={styles.arrow}>
            <OutsideArrow tone="label" />
          </View>
          <View style={styles.words}>
            <Words kind="tool" tone={tone}>
              {shown}
            </Words>
            <Dotted kind="detail">{says}</Dotted>
          </View>
        </Pressable>
      )}
    </WholeWords>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, spacing }) => ({
  nothing: { paddingVertical: spacing.close, paddingHorizontal: spacing.page },
  events: { gap: spacing.close, paddingTop: spacing.heading, paddingHorizontal: spacing.page },
  event: {
    ...onlyShown({ colours, grow, lines, radii }),
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: spacing.beside,
    maxWidth: "100%",
    marginLeft: grow(-11),
    paddingVertical: grow(7),
    paddingHorizontal: spacing.beside,
  },
  arrow: { marginTop: grow(5) },
  words: { flexShrink: 1, minWidth: 0 },
}));
