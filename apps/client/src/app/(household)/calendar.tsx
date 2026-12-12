import { CalendarScreen } from "../../calendar/calendar-screen";
import { ViewPlaceContext } from "../../shell/in-front";

const calendar = { kind: "calendar" } as const;

export default function Calendar() {
  return (
    <ViewPlaceContext value={calendar}>
      <CalendarScreen />
    </ViewPlaceContext>
  );
}
