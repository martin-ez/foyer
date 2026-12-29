import { useCallback } from "react";
import { useWindowDimensions } from "react-native";
import { type Design, designOfDays, OwnDesign, useDesign } from "../design/design";
import {
  ByTitle,
  fitsByTitle,
  isLargeText,
  roomUnderTitle,
  type TitleWords,
} from "../frame/by-title";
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
  const underTitle = isLargeText(design) ? roomUnderTitle(design) : 0;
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
        over={<StaysByTitle today={today} />}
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
            <PhoneMonth month={id} isShown={isShown} underTitle={underTitle} />
          )
        }
      </TurningPage>
      <OpenedEvent place={event.openEvent} onClose={event.closeEvent} />
    </>
  );
}

const daysWords = { before: "The days before", after: "The days after" };

function StaysByTitle({ today }: { today: string }) {
  const design = useDesign();
  const choose = useCallback(
    (choice: CalendarShows) => {
      if (choice === "month") showMonthOf(calendarAt.get().day ?? today, today);
    },
    [today],
  );
  return (
    <ByTitle isUnder={isLargeText(design)}>
      <ShowsWhat isSnug onChoose={choose} />
    </ByTitle>
  );
}

const chooserWide = 128;

function thatFits(month: TitleWords, design: Design, width: number): TitleWords {
  const wide = isLargeText(design) ? 0 : chooserWide;
  const fits = fitsByTitle(month, wide, design, width);
  return fits ? month : { ...month, name: month.name.slice(0, 3) };
}
