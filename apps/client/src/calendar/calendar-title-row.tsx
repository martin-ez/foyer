import type { ReactNode } from "react";
import { Button } from "../design/buttons";
import { useLayout } from "../design/styles";
import { Arrows, TitleRow } from "../shell/title-row";
import { todayTitle } from "../today/today-title";
import { calendarTitle, showsToday } from "./calendar-title";
import { type CalendarView, stepCalendar } from "./calendar-view";
import { SpanSwitch } from "./span-switch";

/** The Calendar's title row: what it shows, the Today button away from today, arrows that move by
 *  its span, and on a wide screen its switch between a day, a week and a month, which a phone's
 *  pile of papers stands in for. */
export function CalendarTitleRow({
  view,
  today,
  before,
  onView,
}: {
  view: CalendarView;
  today: string;
  before?: ReactNode;
  onView: (view: CalendarView) => void;
}) {
  const { wide } = useLayout();
  const named =
    view.span === "day" ? todayTitle(view.date, today) : calendarTitle(view, today, wide);
  return (
    <TitleRow title={named.title} subtitle={named.subtitle} before={before}>
      {showsToday(view, today) ? null : (
        <Button title="Today" small onPress={() => onView({ ...view, date: today })} />
      )}
      <Arrows unit={view.span} onStep={(steps) => onView(stepCalendar(view, steps))} />
      {wide ? <SpanSwitch span={view.span} onPick={(span) => onView({ ...view, span })} /> : null}
    </TitleRow>
  );
}
