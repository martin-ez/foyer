import type {
  HabitServiceAddRequestJson,
  HabitServiceAddResponseJson,
  HabitServiceDeleteRequestJson,
  HabitServiceDeleteResponseJson,
  HabitServiceListRequestJson,
  HabitServiceListResponseJson,
  HabitServiceRestartRequestJson,
  HabitServiceRestartResponseJson,
  HabitServiceSetRequestJson,
  HabitServiceSetResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/habit_pb";
import { call, type Next } from "./api.ts";
import { act, changeWords } from "./changing.ts";
import type { Command, Option, Refusal, Root, Taken } from "./command.ts";
import { habitWords } from "./describe-items.ts";
import { idsIn, mistyped, said, textIn } from "./options.ts";
import { dailyPuzzle, notConnected, shareUsedUp } from "./refusals.ts";

const several: Taken = {
  name: "id",
  does: "The habit's id, or several with spaces between them.",
  many: true,
};

const colourOption: Option = {
  name: "colour",
  value: "name",
  does: "Its colour: terracotta, sage, berry, slate, ochre, plum, teal or moss.",
};

const noHabit: Refusal = {
  when: "Nothing you see has that id, or it isn't a habit",
  whatToDo: "See yours with foyer habit list, and the deleted ones with --deleted.",
};

const list: Command = {
  name: "list",
  kind: "look",
  does: "Lists your habits, the daily puzzle first, with which are ticked and how long you've kept each up.",
  options: [
    { name: "on", value: "day", does: "Shows which were ticked that day, instead of today." },
    { name: "deleted", does: "Lists the deleted ones instead." },
  ],
  examples: [
    {
      run: "foyer habit list",
      answer: `Today, 2026-12-02
019ae0f4-6c06-7d15-9a83-b7c2e40f615d  - [x] Daily puzzle · 3 days in a row · 3 times in all · plum
01a221a3-e99a-7e63-a1d8-4c0b95f72e16  - [ ] Read · 12 days in a row · 12 times in all · sage
01a221a3-e99b-70b5-92fc-e8a61d3c7f04  - [x] Stretch · 4 weeks in a row · 4 times in all · teal`,
    },
    {
      run: "foyer habit list --on 2026-11-30",
      answer: `On 2026-11-30
019ae0f4-6c06-7d15-9a83-b7c2e40f615d  - [x] Daily puzzle · 3 days in a row · 3 times in all · plum
01a221a3-e99a-7e63-a1d8-4c0b95f72e16  - [x] Read · 12 days in a row · 12 times in all · sage
01a221a3-e99b-70b5-92fc-e8a61d3c7f04  - [ ] Stretch · 4 weeks in a row · 4 times in all · teal`,
    },
    {
      run: "foyer habit list --deleted --json",
      answer: `{
  "habits": [
    {
      "id": "01a221a3-e99c-7d19-b3a7-06f2e58c9b41",
      "title": "Guitar",
      "in": [
        {
          "id": "019ae0f4-6c05-7c2e-b1f8-93d06ae4715b",
          "title": "Habits"
        }
      ],
      "habit": {
        "colour": "plum",
        "times": 2,
        "deletedOn": "2026-11-20"
      }
    }
  ],
  "on": "2026-12-02"
}`,
    },
  ],
  refusals: [
    {
      when: "The day isn't written as one, or is still to come",
      whatToDo: "Write it as in 2026-12-02. foyer calendar today says which day it is.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["item tick", "habit add", "habit restart"],
  async run(given, on) {
    const day = textIn(given, "on");
    const deleted = given.deleted === true;
    const asked = {
      ...said({ on: day }),
      ...(deleted ? { deleted } : {}),
    } satisfies HabitServiceListRequestJson;
    const json = await call<HabitServiceListResponseJson>(on, "HabitService/List", asked, {
      invalid_argument: "foyer habit list --help",
    });
    const habits = (json.habits ?? []).map(habitWords);
    if (habits.length === 0) return { json, text: "No habit is deleted." };
    const head = day === undefined ? `Today, ${json.on}` : `On ${json.on}`;
    return { json, text: [...(deleted ? [] : [head]), ...habits].join("\n") };
  },
};

const add: Command = {
  name: "add",
  kind: "change",
  does: "Adds a habit, which only you ever see.",
  takes: { name: "title", does: "What you'd like to do often, in one line.", many: true },
  options: [
    { ...colourOption, does: `${colourOption.does} It's the one the fewest have if left out.` },
    {
      name: "icon",
      value: "name",
      does: "The icon beside its title, by a name from foyer help icons.",
    },
  ],
  examples: [
    {
      run: "foyer habit add Draw something",
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  - [ ] Draw something · terracotta

Added the habit “Draw something”. Seen only by you.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: "foyer habit add Cycle to work --colour moss --icon bicycle --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Added the habit “Cycle to work”"
  },
  "habit": {
    "id": "01a221a3-fd24-7e15-8b72-c49a0d6f3518",
    "title": "Cycle to work",
    "in": [
      {
        "id": "019ae0f4-6c05-7c2e-b1f8-93d06ae4715b",
        "title": "Habits"
      }
    ],
    "icon": "bicycle",
    "habit": {
      "colour": "moss"
    }
  }
}`,
    },
  ],
  refusals: [
    {
      when: "The title is empty or too long, or no colour or icon is called that",
      whatToDo: "Do what the refusal says.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["item tick", "item set", "habit set"],
  async run(given, on) {
    const asked = {
      title: String(given.title),
      ...said({ colour: textIn(given, "colour"), icon: textIn(given, "icon") }),
    } satisfies HabitServiceAddRequestJson;
    const json = await act<HabitServiceAddResponseJson>(on, "HabitService/Add", asked, {
      invalid_argument: "foyer habit add --help",
    });
    const { habit = {}, action } = json;
    return { json, text: changeWords(habitWords(habit), action, {}) };
  },
};

const set: Command = {
  name: "set",
  kind: "change",
  does: "Changes a habit's colour, on every day it was done.",
  takes: several,
  options: [colourOption],
  examples: [
    {
      run: "foyer habit set 01a221a3-e99a-7e63-a1d8-4c0b95f72e16 --colour berry",
      answer: `01a221a3-e99a-7e63-a1d8-4c0b95f72e16  - [ ] Read · 12 days in a row · 12 times in all · berry

Changed the colour of “Read”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer habit set 01a221a3-e99b-70b5-92fc-e8a61d3c7f04 --colour teal",
      answer: `01a221a3-e99b-70b5-92fc-e8a61d3c7f04  - [x] Stretch · 4 weeks in a row · 4 times in all · teal

Nothing changed, since it was like that already.`,
    },
  ],
  refusals: [
    noHabit,
    dailyPuzzle,
    { when: "No colour is called that", whatToDo: "Choose one of those the refusal names." },
    notConnected,
    shareUsedUp,
  ],
  related: ["item set", "habit list"],
  async run(given, on) {
    const colour = textIn(given, "colour");
    if (colour === undefined) throw mistyped("Say which colour: --colour <name>.", "habit set");
    const asked = { ids: idsIn(given), colour } satisfies HabitServiceSetRequestJson;
    const next = nextFor("habit set");
    const json = await act<HabitServiceSetResponseJson>(on, "HabitService/Set", asked, next);
    return { json, text: changeWords(allWords(json), json.action) };
  },
};

const remove: Command = {
  name: "delete",
  kind: "change",
  does: "Deletes a habit with its date and what's on its page, but keeps the days it was done.",
  takes: several,
  options: [
    { name: "days-too", does: "Removes the days it was done too, also of one deleted before." },
  ],
  examples: [
    {
      run: "foyer habit delete 01a221a3-e99a-7e63-a1d8-4c0b95f72e16",
      answer: `01a221a3-e99a-7e63-a1d8-4c0b95f72e16  ▸ Read · deleted on 2026-12-02 · 12 times in all · sage

Deleted “Read”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer habit delete 01a221a3-e99c-7d19-b3a7-06f2e58c9b41 --days-too",
      answer: `Deleted “Guitar” with the days it was done.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
  ],
  refusals: [
    noHabit,
    dailyPuzzle,
    {
      when: "Someone is writing on its page now",
      whatToDo: "Try again later: they count as writing until a minute after their last letter.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["habit restart", "habit list", "history undo"],
  async run(given, on) {
    const asked = {
      ids: idsIn(given),
      ...(given["days-too"] ? { daysToo: true } : {}),
    } satisfies HabitServiceDeleteRequestJson;
    const next = nextFor("habit delete");
    const json = await act<HabitServiceDeleteResponseJson>(on, "HabitService/Delete", asked, next);
    return { json, text: changeWords(allWords(json), json.action) };
  },
};

const restart: Command = {
  name: "restart",
  kind: "change",
  does: "Starts a deleted habit again, with all the days it was done.",
  takes: { ...several, does: `${several.does} foyer habit list --deleted gives them.` },
  options: [],
  examples: [
    {
      run: "foyer habit restart 01a221a3-e99c-7d19-b3a7-06f2e58c9b41",
      answer: `01a221a3-e99c-7d19-b3a7-06f2e58c9b41  - [ ] Guitar · 2 times in all · plum

Started “Guitar” again.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer habit restart 01a221a3-e99a-7e63-a1d8-4c0b95f72e16",
      answer: `01a221a3-e99a-7e63-a1d8-4c0b95f72e16  - [ ] Read · 12 days in a row · 12 times in all · sage

Nothing changed, since it was like that already.`,
    },
  ],
  refusals: [noHabit, notConnected, shareUsedUp],
  related: ["habit delete", "habit list"],
  async run(given, on) {
    const asked = { ids: idsIn(given) } satisfies HabitServiceRestartRequestJson;
    const next = nextFor("habit restart");
    const json = await act<HabitServiceRestartResponseJson>(
      on,
      "HabitService/Restart",
      asked,
      next,
    );
    return { json, text: changeWords(allWords(json), json.action) };
  },
};

/** What a member would like to do often, which only they see. */
export const habit: Root = {
  name: "habit",
  does: "Lists, adds and deletes your habits.",
  about: `A habit is something your member would like to do often, such as reading. Only they ever see it, and it can't be shared or moved to a space.

It's done for a day. foyer item tick ticks one for today, or for a day before with --only, and foyer item untick takes that back.

The number beside one is how many days or weeks in a row it was done, whichever is more. A week counts with one day done. One missed day or week is let go, and today and this week never count as missed. Nobody is ever told that they missed one, so don't be the first.

A habit is an item too: foyer item show opens its page, and foyer item set renames it, or gives it an icon or a date. A date puts it on the calendar as a reminder. It's never late, and other days can be ticked all the same.

The daily puzzle is a habit that everyone has, and it comes first. Your member solves it in the app, which is what ticks it, so it can't be ticked, changed or deleted from here.

Deleting one keeps the days it was done, unless you say --days-too. One that was never done goes altogether.`,
  commands: [list, add, set, remove, restart],
};

function allWords({ habits = [] }: Pick<HabitServiceSetResponseJson, "habits">): string {
  return habits.map(habitWords).join("\n");
}

function nextFor(path: string): Next {
  return {
    not_found: "foyer habit list",
    failed_precondition: `foyer ${path} --help`,
    invalid_argument: `foyer ${path} --help`,
  };
}
