import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { DayBesideList } from "../calendar/day-page";
import { useOpenedOnDay } from "../calendar/opened-on-day";
import { useMinute } from "../calendar/use-minute";
import { Button } from "../design/buttons";
import { useLayout } from "../design/styles";
import { addDays, localToday } from "../page/calendar-date";
import { BringListBack } from "../page/page-bar";
import { CaptureAtFoot } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { Arrows, TitleRow } from "../shell/title-row";
import { DayTasks, listedItems } from "./day-tasks";
import { eventTodayShows } from "./today-event";
import { TodayEventTicket } from "./today-event-ticket";
import { todayTitle } from "./today-title";

/** Today: the open tasks of the day it shows, from every space that isn't archived, and on a wide
 *  screen the day's page beside them. A task ticked while it's in front stays, crossed out, until
 *  another view or day is shown. */
export function TodayScreen() {
  const { state } = useHousehold();
  const { wide, margin } = useLayout();
  const now = useMinute();
  const today = localToday(new Date(now));
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const [spread, setSpread] = useState(false);
  const opened = useOpenedOnDay();
  const event = day === today && !wide ? eventTodayShows(listedItems(state), new Date(now)) : null;
  const show = (date: string) => {
    opened.stopAdding();
    setPicked(date === today ? null : date);
  };
  const named = todayTitle(day, today);

  const title = (
    <TitleRow
      title={named.title}
      subtitle={named.subtitle}
      before={
        wide && spread ? <BringListBack kind="day" onPress={() => setSpread(false)} /> : undefined
      }
    >
      {day === today ? null : <Button title="Today" small onPress={() => show(today)} />}
      <Arrows unit="day" onStep={(steps) => show(addDays(day, steps))} />
    </TitleRow>
  );
  const list = (
    <DayTasks
      day={day}
      today={today}
      before={
        event ? (
          <TodayEventTicket
            shown={event}
            space={state.spaces.find(({ id }) => id === event.event.spaceId)}
            onOpen={() => opened.open(event.event.id)}
          />
        ) : null
      }
      onOpenItem={opened.open}
    />
  );

  if (!wide) {
    return (
      <View style={styles.fill}>
        {title}
        {opened.shown}
        {list}
      </View>
    );
  }
  return (
    <DayBesideList
      day={day}
      today={today}
      title={title}
      list={
        <>
          {opened.shown}
          {list}
          {spread ? null : <CaptureAtFoot inset={margin} />}
        </>
      }
      spread={spread}
      onSpread={setSpread}
      onShow={show}
      onOpenItem={opened.open}
      onAddAt={opened.addAt}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
