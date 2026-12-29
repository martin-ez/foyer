import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type HostInstance,
  Pressable,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { OutsideArrow, SpaceTab } from "../design/marks";
import { elementOf, scrollerOf } from "../design/moved-view";
import { ScrollView } from "../design/scroll-view";
import { opensWithEnter, scrollsDown } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { RoomForCover } from "../frame/paper-page";
import { PagePartsContext, useFading } from "../frame/parts";
import { useClock } from "../household/clock";
import { useView } from "../household/household-context";
import { CaretInSight } from "../writing/caret-in-sight";
import { useEditor } from "../writing/editor-context";
import { Paper } from "../writing/paper";
import { OpenedEvent } from "./calendar-page";
import { daysFacts, type EventNameFacts, type NameFacts } from "./day-facts";
import { HoursOfDays } from "./hours-of-days";
import { hoursOfToday } from "./today-hours-at";
import { useToneUntilOver } from "./tone-until-over";
import { useCarrying } from "./use-carrying";
import { ShowBefore } from "./week-headings";

/** The hours of today, beside its list, for its tasks to get a time. */
export function TodayHours() {
  const clock = useClock();
  const { today } = clock;
  const editor = useEditor();
  const parts = use(PagePartsContext);
  const { edges, spacing } = useDesign();
  const styles = useStyles();
  const window = useRef<HostInstance>(null);
  const scroller = useRef<HTMLElement | null>(null);
  const fading = useFading();
  const paper = useMemo(
    () => new Paper("today", "today", { day: today, toolsOver: hoursOfToday }),
    [today],
  );
  useEffect(() => () => editor.left(paper), [editor, paper]);
  const carrying = useCarrying(paper, window);
  const facts = useView(({ asPlanned }) => daysFacts(asPlanned, clock, [today]));
  const [showsBefore, setShowsBefore] = useState(false);
  const firstHour = showsBefore ? 0 : (facts.days[0]?.firstHour ?? 0);
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const toggleEvent = useCallback((place: string) => {
    setOpenEvent((now) => (now === place ? null : place));
  }, []);
  const names = [...facts.lasting, ...(facts.days[0]?.names ?? [])];
  return (
    <View
      ref={(view) => {
        window.current = view;
        parts.moved = view && elementOf(view);
      }}
      style={StyleSheet.absoluteFill}
    >
      <ScrollView
        ref={(view: ScrollViewInstance | null) => {
          scroller.current = scrollerOf(view);
          parts.scroll = scroller.current;
        }}
        showsVerticalScrollIndicator={false}
        style={[StyleSheet.absoluteFill, scrollsDown]}
        contentContainerStyle={{ paddingBottom: edges.bottom + spacing.pageEnd }}
      >
        <View ref={fading} style={styles.all}>
          {firstHour > 0 ? (
            <View style={styles.before}>
              <ShowBefore onPress={() => setShowsBefore(true)} />
            </View>
          ) : null}
          <View style={styles.names}>
            {names.map((name) =>
              "calendar" in name ? (
                <EventName
                  key={name.place}
                  event={name}
                  isOpen={name.place === openEvent}
                  onOpen={toggleEvent}
                />
              ) : (
                <Name key={name.place} thing={name} />
              ),
            )}
          </View>
          <HoursOfDays
            days={facts.days}
            paper={paper}
            firstHour={firstHour}
            carrying={carrying}
            scroller={scroller}
            openEvent={openEvent}
            onOpenEvent={toggleEvent}
          />
          <RoomForCover />
        </View>
      </ScrollView>
      <OpenedEvent place={openEvent} onClose={() => setOpenEvent(null)} />
      <CaretInSight paper={paper} parts={parts} />
    </View>
  );
}

function Name({
  thing: { id, place, name, hue, overAt, spoken, tickedBy },
}: {
  thing: Omit<NameFacts, "which">;
}) {
  const { open: openPage, prepare } = useFrame();
  const styles = useStyles();
  const tone = useToneUntilOver(overAt, "label");
  const open = () => openPage(id, "listed", place);
  return (
    <Pressable
      role="link"
      aria-label={spoken}
      onPressIn={() => prepare(id, "listed")}
      onPress={open}
      {...opensWithEnter(open)}
      style={styles.name}
    >
      <SpaceTab hue={hue} />
      <Words
        kind="inDay"
        tone={name === "" ? "faint" : tone}
        numberOfLines={1}
        style={[styles.words, tickedBy !== null && styles.done]}
      >
        {name || "No name"}
      </Words>
    </Pressable>
  );
}

function EventName({
  event: { place, name, spoken, overAt },
  isOpen,
  onOpen,
}: {
  event: Omit<EventNameFacts, "which">;
  isOpen: boolean;
  onOpen: (place: string) => void;
}) {
  const styles = useStyles();
  const tone = useToneUntilOver(overAt, "label");
  return (
    <Pressable
      role="button"
      aria-label={spoken}
      aria-expanded={isOpen}
      onPress={() => onOpen(place)}
      style={styles.name}
    >
      <OutsideArrow tone="label" />
      <Words kind="onlyShownInDay" tone={tone} numberOfLines={1} style={styles.words}>
        {name || "No name"}
      </Words>
    </Pressable>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  all: { paddingTop: grow(22), paddingLeft: spacing.row, paddingRight: spacing.heading },
  before: { position: "absolute", left: spacing.edge, top: 0, zIndex: 1 },
  names: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: spacing.heading,
    rowGap: grow(4),
    paddingLeft: grow(52),
    paddingBottom: spacing.beside,
  },
  name: { flexDirection: "row", alignItems: "center", gap: spacing.close, maxWidth: "100%" },
  words: { flexShrink: 1, minWidth: 0 },
  done: { textDecorationLine: "line-through" },
}));
