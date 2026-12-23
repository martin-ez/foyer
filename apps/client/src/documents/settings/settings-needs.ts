import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { useEffect } from "react";
import { useStore } from "../frame/store";
import type { Household } from "../household/household";
import { useRead } from "../household/household-context";
import { googleStateOf } from "./google-calendar";
import { whatNeedsALook } from "./needs";
import { syncingWords } from "./usage";
import { usageReading } from "./usage-of-household";

const comesBack = ["focus", "visibilitychange"] as const;

/** What in Settings needs a look, for the menu to say, or null when nothing does. Reads the usage
 *  each time the menu opens, and while it's `open`, each time someone comes back to Foyer. */
export function useSettingsNeeds(household: Household, open: boolean): string | null {
  const { usage } = useStore(usageReading.known);
  const stopped = useStore(household.connection.limited);
  const google = useRead(household.view, ({ rows }) => googleStateOf(rows, household.memberId));
  useEffect(() => {
    if (!open) return;
    const read = () => {
      if (document.visibilityState === "visible") usageReading.read();
    };
    read();
    for (const event of comesBack) window.addEventListener(event, read);
    return () => {
      for (const event of comesBack) window.removeEventListener(event, read);
    };
  }, [open]);
  return whatNeedsALook({
    isClose: syncingWords(usage, stopped, Date.now()) !== null,
    isGoogleStopped: google === GoogleConnectionState.NEEDS_CONNECTING_AGAIN,
  });
}
