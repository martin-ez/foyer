import { Chooser } from "../design/chooser";
import { useColumn } from "../frame/column";
import { useStore } from "../frame/store";
import { type CalendarShows, calendarShows } from "../household/calendar-at";

/** What the calendar shows. Until someone chooses, that's a month on a phone, and a week on a wide
 *  screen. */
export function useCalendarShows(): CalendarShows {
  const isColumn = useColumn() !== null;
  return useStore(calendarShows) ?? (isColumn ? "week" : "month");
}

/** Chooses what the calendar shows: a week or a month. `onChoose` is called right before it does. */
export function ShowsWhat({
  isSnug = false,
  onChoose,
}: {
  /** Whether there's little room for it. */
  isSnug?: boolean;
  onChoose?: (choice: CalendarShows) => void;
}) {
  const shows = useCalendarShows();
  return (
    <Chooser
      name="View"
      choices={[
        { choice: "week", says: "Week" },
        { choice: "month", says: "Month" },
      ]}
      chosen={shows}
      isSnug={isSnug}
      onChoose={(choice) => {
        onChoose?.(choice);
        calendarShows.set(choice);
      }}
    />
  );
}
