import { Code } from "@connectrpc/connect";
import {
  addHabit,
  type ChangeValue,
  change,
  changeHabitColour,
  changeIcon,
  deleteHabit,
  isGoingOn,
  startHabitAgain,
} from "@foyer/shared";
import type { HabitService } from "@foyer/shared/gen/foyer/api/v1/habit_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Doing } from "../connection-actions";
import type { MemberView } from "../member-view";
import { actionIdOf, describeAction } from "./action-answers";
import { type Answers, CallRefusal } from "./answering";
import { checkDay } from "./asked-dates";
import { checkColour, checkIcon } from "./asked-looks";
import { idsAsked } from "./asked-place";
import { describeHabitOn } from "./describing";
import { itemWith, refusePuzzle } from "./finding";
import { titleAsked } from "./item-writing";
import { counted, nameOf, quoted } from "./naming";

/** How the household answers `HabitService`. */
export const habitAnswers: Answers<typeof HabitService> = {
  list({ on: asked, deleted }, { view }) {
    const { today } = view.clock;
    const on = asked || today;
    checkDay(on);
    if (on > today) throw new CallRefusal(Code.InvalidArgument, `${on} is still to come.`);
    const habits = habitsOf(view).filter((item) => isGoingOn(item) !== deleted);
    return { habits: habits.map((item) => describeHabitOn(view, item, on)), on };
  },

  add({ actionId, title: asked, colour, icon }, { actions }) {
    const title = titleAsked(asked);
    checkIcon(icon);
    if (colour !== "") checkColour(colour);
    const { action, about, view } = actions.do(actionIdOf(actionId), (doing) => {
      const { id, changes } = addHabit(rowsOfHabits(doing.view), title);
      doing.make(changes);
      if (colour !== "") doing.make([changeHabitColour(id, colour)]);
      if (icon !== "") doing.make([changeIcon(id, icon)]);
      return { what: `Added the habit ${quoted(title)}`, about: [id] };
    });
    const [habit] = described(view, about);
    return { ...describeAction(action), ...(habit ? { habit } : {}) };
  },

  set({ actionId, ids, colour }, { actions }) {
    checkColour(colour);
    const { action, about, view } = actions.do(actionIdOf(actionId), (doing) =>
      toEach(
        doing,
        ids,
        (named) => `Changed the colour of ${named}`,
        ({ id, habit }) => (habit?.colour === colour ? [] : [changeHabitColour(id, colour)]),
      ),
    );
    return { ...describeAction(action), habits: described(view, about) };
  },

  delete({ actionId, ids, daysToo }, { actions }) {
    const { action, about, view } = actions.do(actionIdOf(actionId), (doing) =>
      toEach(
        doing,
        ids,
        (named) => `Deleted ${named}${daysToo ? " with the days it was done" : ""}`,
        (item, view) => {
          if (daysToo) return [change({ case: "delete", value: { id: item.id } })];
          if (!isGoingOn(item)) return [];
          const isTicked = view.ticksOf(item.id).length > 0;
          return deleteHabit(item, { isTicked, inside: view.idsInside(item.id) });
        },
      ),
    );
    return { ...describeAction(action), habits: described(view, about) };
  },

  restart({ actionId, ids }, { actions }) {
    const { action, about, view } = actions.do(actionIdOf(actionId), (doing) =>
      toEach(
        doing,
        ids,
        (named) => `Started ${named} again`,
        (item, view) => (isGoingOn(item) ? [] : startHabitAgain(item.id, rowsOfHabits(view))),
      ),
    );
    return { ...describeAction(action), habits: described(view, about) };
  },
};

function toEach(
  doing: Doing,
  asked: readonly string[],
  did: (named: string) => string,
  changes: (item: Item, view: MemberView) => readonly ChangeValue[],
) {
  const ids = idsAsked(asked, "habits");
  const { view } = doing;
  const habits = ids.map((id) => habitWith(view, id));
  for (const { id } of habits) doing.make(changes(habitWith(doing.view, id), doing.view));
  const [only] = habits;
  const named = habits.length === 1 && only ? nameOf(view, only) : counted(habits.length, "habit");
  return { what: did(named), about: ids };
}

function habitWith(view: MemberView, id: string): Item {
  const item = itemWith(view, id);
  refusePuzzle(item);
  if (item.habit) return item;
  throw new CallRefusal(Code.FailedPrecondition, `${nameOf(view, item)} isn't a habit.`);
}

function rowsOfHabits(view: MemberView) {
  const { id } = view.habits;
  return { id, rows: view.rowsIn(id) };
}

function habitsOf(view: MemberView): Item[] {
  const { rows } = rowsOfHabits(view);
  return [view.puzzle, ...rows.flatMap((row) => (row.is === "item" ? [row.item] : []))];
}

function described(view: MemberView, ids: readonly string[]) {
  return ids.flatMap((id) => {
    const item = view.item(id);
    return item ? [describeHabitOn(view, item, view.clock.today)] : [];
  });
}
