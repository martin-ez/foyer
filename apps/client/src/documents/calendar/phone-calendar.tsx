import { useCallback } from "react";
import { useWindowDimensions, View } from "react-native";
import { type Design, designOfDays, OwnDesign, stylesFrom, useDesign } from "../design/design";
import { widthOf } from "../design/measure";
import { useFading } from "../frame/parts";
import { TurnButtons, TurningPage } from "../frame/turning-page";
import { type CalendarShows, calendarAt, showMonthOf } from "../household/calendar-at";
import { useClock } from "../household/clock";
import { monthName } from "../household/date-words";
import { monthWords, OpenedEvent } from "./calendar-page";
import { PhoneMonth } from "./phone-month";
import { ShowsWhat } from "./shows-what";
import { useCalendar } from "./use-calendar";
import { Week } from "./week";
import { fewDays } from "./week-layout";

/** The calendar on a phone: a month that fills the screen, or three days of a week by their hours.
 *  A swipe or an arrow turns to what's before or after, and a tap on a day opens it. */
export function PhoneCalendar() {
  const { today } = useClock();
  const design = useDesign();
  const { width } = useWindowDimensions();
  const { isWeek, at, sheets, middleOf, turning, turn, goToday, ofSheet, ofWeek, ...event } =
    useCalendar({ isFew: true, weekTurnsBy: fewDays, isPhone: true });
  const underTitle = isUnderTitle(design) ? design.grow(chooserTall) + design.spacing.beside : 0;
  return (
    <>
      <TurningPage
        seed="cal"
        hue="calendar"
        at={at}
        sheets={sheets.map((id) => ({
          id,
          ...thatFits(monthName(middleOf(id), today), design, width),
        }))}
        turning={turning}
        isWhole
        isStill={isWeek}
        underTitle={underTitle}
        over={<BesideTitle today={today} />}
        buttons={
          <TurnButtons {...(isWeek ? daysWords : monthWords)} onTurn={turn} onToday={goToday} />
        }
      >
        {(id, isShown) =>
          isWeek ? (
            <OwnDesign design={designOfDays(design)}>
              <Week {...ofSheet} {...ofWeek} first={id} isShown={isShown} isTight />
            </OwnDesign>
          ) : (
            <PhoneMonth month={id} underTitle={underTitle} />
          )
        }
      </TurningPage>
      <OpenedEvent place={event.openEvent} onClose={event.closeEvent} />
    </>
  );
}

const daysWords = { before: "The days before", after: "The days after" };

/** What the calendar shows, for someone to choose. It stays by the title while what's under it
 *  turns. */
function BesideTitle({ today }: { today: string }) {
  const fading = useFading();
  const design = useDesign();
  const styles = useStyles();
  const choose = useCallback(
    (choice: CalendarShows) => {
      if (choice === "month") showMonthOf(calendarAt.get().day ?? today, today);
    },
    [today],
  );
  return (
    <View ref={fading} style={isUnderTitle(design) ? styles.under : styles.beside}>
      <ShowsWhat isSnug onChoose={choose} />
    </View>
  );
}

const largeText = 1.2;
const chooserInset = 3;
const chooserWide = 128;
const chooserTall = 44;

function isUnderTitle({ scale }: Design): boolean {
  return scale >= largeText;
}

function thatFits(
  month: ReturnType<typeof monthName>,
  design: Design,
  width: number,
): ReturnType<typeof monthName> {
  const { grow, spacing, text } = design;
  const wide = (
    words: string,
    { fontFamily, fontSize, fontWeight }: Design["text"]["placeTitle"],
  ) =>
    widthOf(words, {
      family: String(fontFamily),
      size: Number(fontSize),
      weight: Number(fontWeight),
    });
  const chooser = isUnderTitle(design) ? 0 : grow(chooserWide) + spacing.beside;
  const year = month.beside ? spacing.beside + wide(month.beside, text.besideTitle) : 0;
  const fits = wide(month.name, text.placeTitle) + year <= width - 2 * spacing.page - chooser;
  return fits ? month : { ...month, name: month.name.slice(0, 3) };
}

const useStyles = stylesFrom(({ grow, spacing, text }) => ({
  beside: { position: "absolute", top: grow(-1), right: spacing.edge },
  under: {
    position: "absolute",
    top: Number(text.placeTitle.lineHeight) + spacing.close,
    left: spacing.page - grow(chooserInset),
  },
}));
