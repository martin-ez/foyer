import { useWindowDimensions, View } from "react-native";
import { designOfDays, OwnDesign, useDesign } from "../design/design";
import { PlacePaint } from "../design/paint";
import {
  ByTitle,
  fitsByTitle,
  isLargeText,
  roomUnderTitle,
  type TitleWords,
} from "../frame/by-title";
import { Page, PlaceTitle } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { Rest, SheetsInRow, Swiped, TurnButtons } from "../frame/turning-page";
import { type CalendarShows, showMonthOf } from "../household/calendar-at";
import { useClock } from "../household/clock";
import { monthName } from "../household/date-words";
import { monthWords, OpenedEvent } from "./calendar-page";
import { PhoneMonth, Weekdays } from "./phone-month";
import { PhoneWeek } from "./phone-week";
import { ShowsWhat } from "./shows-what";
import { type Calendar, useCalendar } from "./use-calendar";
import { dayAt } from "./week-layout";

/** The calendar on a phone: a month that fills the screen, or three days of a week by their hours.
 *  A swipe or an arrow goes to what's before or after, under a title that stays, and a tap on a day
 *  opens it. */
export function PhoneCalendar() {
  const { today } = useClock();
  const design = useDesign();
  const calendar = useCalendar({ isFew: true, isPhone: true });
  const { isWeek, at, sheets, middleOf, turning, stepping, turn, goToday } = calendar;
  const underTitle = isLargeText(design) ? roomUnderTitle(design) : 0;
  const { name } = useTitleThatFits(middleOf(at));
  return (
    <>
      <Page
        name={name}
        paint={paint}
        behind={<PlacePaint {...paint} />}
        end={<TurnButtons {...(isWeek ? daysWords : monthWords)} onTurn={turn} onToday={goToday} />}
        isWhole
        isStill={isWeek}
      >
        <Swiped turning={isWeek ? stepping : turning} isStill={isWeek}>
          <TitleOfWhatsComing {...calendar} underTitle={underTitle} today={today} />
          <Rest isStill={isWeek}>
            {isWeek ? (
              <OwnDesign design={designOfDays(design)}>
                <PhoneWeek
                  {...calendar.ofSheet}
                  {...calendar.ofPhoneWeek}
                  first={at}
                  stepping={stepping}
                />
              </OwnDesign>
            ) : (
              <>
                <Weekdays />
                <SheetsInRow turning={turning} ids={sheets} at={at}>
                  {(id, isShown) => (
                    <PhoneMonth month={id} isShown={isShown} underTitle={underTitle} />
                  )}
                </SheetsInRow>
              </>
            )}
          </Rest>
        </Swiped>
      </Page>
      <OpenedEvent place={calendar.openEvent} onClose={calendar.closeEvent} />
    </>
  );
}

const paint = { seed: "cal", hue: "calendar" } as const;
const daysWords = { before: "The days before", after: "The days after" };

function TitleOfWhatsComing({
  isWeek,
  at,
  goingTo,
  stepping: { steps },
  middleOf,
  underTitle,
  today,
}: Pick<Calendar, "isWeek" | "at" | "goingTo" | "stepping" | "middleOf"> & {
  underTitle: number;
  today: string;
}) {
  const goal = useStore(steps.goal);
  const month = useStore(goingTo) ?? at;
  const named = middleOf(isWeek ? dayAt(goal) : month);
  const choose = (choice: CalendarShows) => {
    if (choice === "month") showMonthOf(named, today);
  };
  return (
    <View>
      <PlaceTitle {...useTitleThatFits(named)} />
      {underTitle > 0 ? <View style={{ height: underTitle }} /> : null}
      <ByTitle isUnder={underTitle > 0}>
        <ShowsWhat isSnug onChoose={choose} />
      </ByTitle>
    </View>
  );
}

const chooserWide = 128;

function useTitleThatFits(day: string): TitleWords {
  const { today } = useClock();
  const design = useDesign();
  const { width } = useWindowDimensions();
  const month = monthName(day, today);
  const wide = isLargeText(design) ? 0 : chooserWide;
  const fits = fitsByTitle(month, wide, design, width);
  return fits ? month : { ...month, name: month.name.slice(0, 3) };
}
