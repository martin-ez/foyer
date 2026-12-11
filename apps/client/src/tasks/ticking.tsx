import { createContext, type ReactNode, use, useState } from "react";
import { feel } from "../design/motion";
import { useHousehold } from "../shell/household";
import { Question } from "../shell/question";
import { doneTasks, openTasksUnder } from "./task-lists";

type Tick = (itemId: string, done: boolean, occurrence?: string) => void;

const TickContext = createContext<Tick | null>(null);

/** Lets the views inside it tick and untick tasks with `useTick`. Ticking a task with open tasks
 *  under it first asks, on a sheet, whether to tick them too, or only the task itself. Needs a
 *  `SheetsProvider` around it. */
export function TickingProvider({ children }: { children: ReactNode }) {
  const { sync } = useHousehold();
  const [asking, setAsking] = useState<{ itemId: string; under: string[] } | null>(null);
  const tick: Tick = (itemId, done, occurrence) => {
    if (!done) {
      sync.untickTask(itemId, occurrence);
      return;
    }
    const { items, completions } = sync.getState();
    const under = openTasksUnder(itemId, items, doneTasks(items, completions.values()));
    if (under.length > 0) {
      setAsking({ itemId, under: under.map(({ id }) => id) });
      return;
    }
    sync.tickTask(itemId);
    feel("tick");
  };
  const title = asking ? (sync.getState().items.get(asking.itemId)?.title ?? "this task") : "";
  const count = asking?.under.length ?? 0;
  const answer = (ticking: string[]) => {
    if (ticking.length > 0) {
      sync.tickTasks(ticking);
      feel("tick");
    }
    setAsking(null);
  };

  return (
    <TickContext value={tick}>
      {children}
      {asking ? (
        <Question
          question={`Tick “${title}”?`}
          detail={
            count === 1
              ? "It has an open task under it. Tick it too, or only this task?"
              : `It has ${count} open tasks under it. Tick them too, or only this task?`
          }
          keep={{ title: "Cancel", onPress: () => answer([]) }}
          others={[{ title: "Only this task", onPress: () => answer([asking.itemId]) }]}
          go={{
            title: count === 1 ? "Tick it too" : "Tick them too",
            onPress: () => answer([asking.itemId, ...asking.under]),
          }}
        />
      ) : null}
    </TickContext>
  );
}

/** Ticks a task when `done`, asking first about open tasks under it, or unticks it: the
 *  occurrence given, or its current one. Needs a `TickingProvider` around the calling component. */
export function useTick(): Tick {
  const tick = use(TickContext);
  if (!tick) throw new Error("useTick needs a TickingProvider around it.");
  return tick;
}
