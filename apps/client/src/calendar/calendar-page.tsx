import { type ReactNode, use, useCallback } from "react";
import { type HostInstance, StyleSheet, useWindowDimensions, View } from "react-native";
import { stylesFrom } from "../design/design";
import { elementOf } from "../design/moved-view";
import { PlacePaint } from "../design/paint";
import { calendarShares } from "../design/tokens";
import { fromCorner } from "../design/views";
import { WholeWords } from "../design/whole-words";
import { Words } from "../design/words";
import { PagePartsContext, useFading } from "../frame/parts";
import { useStore } from "../frame/store";
import { TopOfPage } from "../frame/top-of-page";
import { Sheets, TurnButtons } from "../frame/turning-page";
import { useClock } from "../household/clock";
import { monthName } from "../household/date-words";
import { useView } from "../household/household-context";
import { EventCard } from "./event-card";
import { eventCardOf } from "./other-events";
import { ShowsWhat } from "./shows-what";
import { SmallMonth } from "./small-month";
import { useCalendar } from "./use-calendar";
import { Week } from "./week";
import { WideMonth } from "./wide-month";

/** The calendar on a wide screen: a week by its hours, or a month. The arrows and a swipe turn to the
 *  one before or after, and what's opened from it goes beside it. */
export function CalendarPage() {
  const parts = use(PagePartsContext);
  const { width } = useWindowDimensions();
  const isBeside = useStore(parts.opened) !== null;
  const isNarrow = width <= calendarShares.from;
  const isFew = isBeside && isNarrow;
  const { isWeek, at, sheets, middleOf, turning, turn, goToday, ofSheet, ofWeek, ...event } =
    useCalendar({ isFew });
  return (
    <Whole
      head={
        <Head
          month={middleOf(at)}
          isShort={isFew}
          onTurn={turn}
          onToday={goToday}
          words={isWeek ? weekWords : monthWords}
        />
      }
    >
      <Sheets turning={turning} ids={sheets} at={at} isStill>
        {(id, isShown) =>
          isWeek ? (
            <Week
              {...ofSheet}
              {...ofWeek}
              first={id}
              isShown={isShown}
              isTight={isBeside || isNarrow}
            />
          ) : isFew ? (
            <SmallMonth month={id} isShown={isShown} carrying={ofSheet.carrying} />
          ) : (
            <WideMonth {...ofSheet} month={id} isShown={isShown} />
          )
        }
      </Sheets>
      <OpenedEvent place={event.openEvent} onClose={event.closeEvent} />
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

const weekWords = { before: "The week before", after: "The week after" };
/** What turns a month. */
export const monthWords = { before: "The month before", after: "The month after" };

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
  const title = isShort ? name.slice(0, 3) : name;
  return (
    <WholeWords words={title} kind="placeTitle" style={styles.head}>
      {(shown) => (
        <>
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
              <Words kind="placeTitle">{shown}</Words>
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
        </>
      )}
    </WholeWords>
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
    marginTop: grow(30),
    marginBottom: grow(22),
    marginLeft: grow(28),
    marginRight: spacing.edge,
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
