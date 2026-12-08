import { useEffect, useState } from "react";
import { localToday } from "../page/calendar-date";

/** Today's date by the device's clock and time zone, as an ISO 8601 date, which moves on within a
 *  minute of midnight. Unlike the time now, it changes only once a day. */
export function useToday(): string {
  const [today, setToday] = useState(() => localToday());
  useEffect(() => {
    const timer = setInterval(() => setToday(localToday()), minute);
    return () => clearInterval(timer);
  }, []);
  return today;
}

const minute = 60_000;
