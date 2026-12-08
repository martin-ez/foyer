import { type ReactNode, useState } from "react";
import { useHousehold } from "../shell/household";
import { useOpenItem } from "../shell/layers";
import { AddToDay } from "./add-to-day";

/** A spot tapped on a calendar page: its day, and its time in minutes after midnight, or null in
 *  the day's head. */
export type TappedOnDay = { date: string; time: number | null };

/** What a day's view opens: an item, as a layer in front of it, and above its list what can be
 *  added at a spot tapped on its page. */
export type OpenedOnDay = {
  /** What can be added, while open. */
  shown: ReactNode;
  /** Opens an item as a layer in front of the view. */
  open: (itemId: string) => void;
  /** Opens what can be added at a spot tapped on the day's page. */
  addAt: (tapped: TappedOnDay) => void;
  /** Closes what can be added, as when another day is shown. */
  stopAdding: () => void;
};

/** What a day's view, Today or the Calendar's day, opens. */
export function useOpenedOnDay(): OpenedOnDay {
  const { state, sync } = useHousehold();
  const openItem = useOpenItem();
  const [adding, setAdding] = useState<TappedOnDay | null>(null);
  const shown = adding ? (
    <AddToDay
      key={`${adding.date} ${adding.time}`}
      date={adding.date}
      time={adding.time}
      state={state}
      sync={sync}
      onClose={() => setAdding(null)}
    />
  ) : null;
  return {
    shown,
    open: (itemId) => {
      setAdding(null);
      openItem(itemId);
    },
    addAt: setAdding,
    stopAdding: () => setAdding(null),
  };
}
