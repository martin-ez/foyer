import { useEffect } from "react";
import type { Connection } from "../frame/connection";
import { useStore } from "../frame/store";
import { syncingWords } from "./usage";
import { usageReading } from "./usage-of-household";

/** What in Settings needs a look, for the menu to say, or null when nothing does. Reads the usage
 *  each time the menu is `open`. */
export function useSettingsNeeds(connection: Connection, open: boolean): string | null {
  const { usage } = useStore(usageReading.known);
  const stopped = useStore(connection.limited);
  useEffect(() => {
    if (open) usageReading.read();
  }, [open]);
  const close = syncingWords(usage, stopped, Date.now()) !== null;
  return close ? "close to today’s limit" : null;
}
