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

type Habit = {
  name: string;
  colour: SpaceColour;
  icon: ItemIcon;
  startedDaysAgo: number;
  shareDone: number;
  onWeekdays?: readonly number[];
  lastInARow?: number;
  missedBefore?: number;
  isToday?: boolean;
  isDeleted?: boolean;
};

const habits: readonly Habit[] = [
  {
    name: "Read",
    colour: "slate",
    icon: "book-open",
    startedDaysAgo: 340,
    shareDone: 0.9,
    lastInARow: 6,
    missedBefore: 17,
  },
  {
    name: "Stretch",
    colour: "terracotta",
    icon: "sunrise",
    startedDaysAgo: 210,
    shareDone: 0.93,
    lastInARow: 65,
    isToday: true,
  },
  {
    name: "Go for a run",
    colour: "sage",
    icon: "footprints",
    startedDaysAgo: 280,
    shareDone: 1,
    onWeekdays: [0, 2, 5],
  },
  {
    name: "Guitar",
    colour: "ochre",
    icon: "guitar",
    startedDaysAgo: 150,
    shareDone: 0.8,
    missedBefore: 9,
  },
  {
    name: "Cold shower",
    colour: "teal",
    icon: "droplets",
    startedDaysAgo: 190,
    shareDone: 0.82,
    missedBefore: 41,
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
  {
    startedDaysAgo,
    shareDone,
    onWeekdays,
    lastInARow = 0,
    missedBefore = 0,
    isToday = false,
  }: Habit,
  today: string,
  chance: () => number,
): string[] {
  const days: string[] = [];
  let wasDone = true;
  for (let ago = startedDaysAgo; ago > 0; ago -= 1) {
    const day = addDays(today, -ago);
    const isUsual: boolean = chance() < (wasDone ? shareDone : 0.55);
    wasDone = onWeekdays
      ? onWeekdays.some((weekday) => addDays(mondayOf(day), weekday) === day)
      : ago <= lastInARow || (ago > lastInARow + missedBefore && isUsual);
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
