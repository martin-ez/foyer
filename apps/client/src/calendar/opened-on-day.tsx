import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ReactNode, useState } from "react";
import { openNote } from "../notebook/open-note";
import { useHousehold } from "../shell/household";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks } from "../tasks/task-lists";
import { AddToDay } from "./add-to-day";
import { EventEditor, spacesWithCalendar } from "./events-panel";

/** A spot tapped on a calendar page: its day, and its time in minutes after midnight, or null in
 *  the day's head. */
export type TappedOnDay = { date: string; time: number | null };

/** What a day's view opens above its list: a task's or an event's editor, or what can be added at
 *  a spot tapped on its page. */
export type OpenedOnDay = {
  /** The editor open, if any. */
  shown: ReactNode;
  /** Opens an item: a note in its space's notebook, and anything else here. */
  open: (itemId: string) => void;
  /** Opens what can be added at a spot tapped on the day's page. */
  addAt: (tapped: TappedOnDay) => void;
  /** Closes what can be added, as when another day is shown, keeping an item's editor open. */
  stopAdding: () => void;
};

/** What a day's view, Today or the Calendar's day, opens above its list. */
export function useOpenedOnDay(): OpenedOnDay {
  const { state, sync } = useHousehold();
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<TappedOnDay | null>(null);
  const item = openId === null ? undefined : state.items.get(openId);
  const open = (itemId: string) => {
    setAdding(null);
    const opened = state.items.get(itemId);
    if (opened?.kind === ItemKind.NOTE) openNote(opened, state.spaces);
    else setOpenId(itemId);
  };
  const close = () => setOpenId(null);
  const shown =
    item?.kind === ItemKind.TASK ? (
      <TaskEditor
        key={item.id}
        task={item}
        done={doneTasks(state.items, state.completions.values()).has(item.id)}
        state={state}
        sync={sync}
        onOpenTask={open}
        onClose={close}
      />
    ) : item?.kind === ItemKind.EVENT ? (
      <EventEditor
        key={item.id}
        event={item}
        spaces={spacesWithCalendar(state.spaces)}
        onOpenTask={open}
        onClose={close}
      />
    ) : adding ? (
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
    open,
    addAt: (tapped) => {
      setOpenId(null);
      setAdding(tapped);
    },
    stopAdding: () => setAdding(null),
  };
}
