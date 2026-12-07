import { useEffect, useState } from "react";

/** The time now, in milliseconds since 1970, which changes as each minute starts. */
export function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), minute - (now % minute));
    return () => clearTimeout(timer);
  }, [now]);
  return now;
}

const minute = 60_000;
