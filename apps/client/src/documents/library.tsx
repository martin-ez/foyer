import { useEffect } from "react";
import type { Library } from "./frame/library";
import { useStore } from "./frame/store";
import { useSynced } from "./household";
import { household } from "./made-up/household";
import { FoundRow, MadeUpPage } from "./made-up/made-up-page";
import { LimitsPage } from "./settings/limits-page";
import { settingsFacts, settingsIds, wayInSettings } from "./settings/pages";
import { PaintPage } from "./settings/paint-page";
import { SettingsPage } from "./settings/settings-page";
import { syncingWords } from "./settings/usage";
import { usageReading } from "./settings/usage-of-household";

/** Every page of the new app: Settings and its own pages, and the household's, which are still
 *  made up. */
export const library: Library = {
  ...household,
  factsOf: (id) => settingsFacts(id) ?? household.factsOf(id),
  wayTo: (id) => wayInSettings(id) ?? household.wayTo(id),
  useMenu: (open) => ({ ...household.useMenu(open), settingsNeeds: useSettingsNeeds(open) }),
  Page,
  Found: FoundRow,
};

function Page({ id }: { id: string }) {
  switch (id) {
    case settingsIds.settings:
      return <SettingsPage />;
    case settingsIds.paint:
      return <PaintPage />;
    case settingsIds.limits:
      return <LimitsPage />;
    default:
      return <MadeUpPage id={id} />;
  }
}

function useSettingsNeeds(open: boolean): string | null {
  const { usage } = useStore(usageReading.known);
  const stopped = useSynced(({ connection }) => connection === "limited");
  useEffect(() => {
    if (open) usageReading.read();
  }, [open]);
  const close = syncingWords(usage, stopped, Date.now()) !== null;
  return close ? "close to today’s limit" : null;
}
