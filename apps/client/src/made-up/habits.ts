import {
  addDays,
  type ChangeValue,
  change,
  changeTick,
  mondayOf,
  newId,
  positionAtEnd,
  type SpaceColour,
} from "@foyer/shared";
import type { ItemIcon } from "../design/item-icons";

/** A made-up habit: how many days ago it was started and how often it was done from then on, or on
 *  which days of the week, with 0 for Monday. `row` is how many days in a row were done up to today,
 *  and `missed` how many went by before those. */
type Habit = {
  name: string;
  colour: SpaceColour;
  icon: ItemIcon;
  began: number;
  share: number;
  weekdays?: readonly number[];
  row?: number;
  missed?: number;
  isToday?: boolean;
  isDeleted?: boolean;
};

const habits: readonly Habit[] = [
  { name: "Read", colour: "slate", icon: "book-open", began: 340, share: 0.9, row: 6, missed: 17 },
  {
    name: "Stretch",
    colour: "terracotta",
    icon: "sunrise",
    began: 210,
    share: 0.93,
    row: 65,
    isToday: true,
  },
  {
    name: "Go for a run",
    colour: "sage",
    icon: "footprints",
    began: 280,
    share: 1,
    weekdays: [0, 2, 5],
  },
  { name: "Guitar", colour: "ochre", icon: "guitar", began: 150, share: 0.8, missed: 9 },
  {
    name: "Cold shower",
    colour: "teal",
    icon: "droplets",
    began: 190,
    share: 0.82,
    missed: 41,
    isDeleted: true,
  },
];

/** The changes that add a year of made-up habits to someone's Habits, as a group for each, to make
 *  one after another. They're the same each time, but for the days they end on. */
export function madeUpHabits(habitsId: string, today: string): ChangeValue[][] {
  const chance = chancesFrom(7);
  let last: string | null = null;
  return habits.map((habit) => {
    const itemId = newId();
    last = positionAtEnd(last ? [last] : []);
    const { name: title, colour, icon, isDeleted } = habit;
    const value = { itemId, parentId: habitsId, position: last, title, icon, habit: { colour } };
    return [
      change({ case: "itemCreate", value }),
      ...daysOf(habit, today, chance).map((day) => changeTick(itemId, day, true, today)),
      ...(isDeleted ? [change({ case: "habitSetEnded", value: { itemId, ended: true } })] : []),
    ];
  });
}

function daysOf(
  { began, share, weekdays, row = 0, missed = 0, isToday = false }: Habit,
  today: string,
  chance: () => number,
): string[] {
  const days: string[] = [];
  let wasDone = true;
  for (let ago = began; ago > 0; ago -= 1) {
    const day = addDays(today, -ago);
    const isUsual: boolean = chance() < (wasDone ? share : 0.55);
    wasDone = weekdays
      ? weekdays.some((weekday) => addDays(mondayOf(day), weekday) === day)
      : ago <= row || (ago > row + missed && isUsual);
    if (wasDone) days.push(day);
  }
  return isToday ? [...days, today] : days;
}

function chancesFrom(seed: number): () => number {
  let at = seed;
  return () => {
    at = (at * 48_271) % 2_147_483_647;
    return at / 2_147_483_647;
  };
}
