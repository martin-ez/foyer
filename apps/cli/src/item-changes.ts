import type { RowJson } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import type {
  ItemServiceAddRequestJson,
  ItemServiceAddResponseJson,
  ItemServiceDeleteRequestJson,
  ItemServiceDeleteResponseJson,
  ItemServiceMoveRequestJson,
  ItemServiceMoveResponseJson,
  ItemServiceSetRequestJson,
  ItemServiceSetResponseJson,
  SkipRequestJson,
  SkipResponseJson,
  TickRequestJson,
  TickResponseJson,
  UntickRequestJson,
  UntickResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/item_pb";
import type { Next } from "./api.ts";
import { act, changeWords } from "./changing.ts";
import type { Command, Option, Taken } from "./command.ts";
import { itemChanged, itemElsewhere, lineWords } from "./describe-items.ts";
import {
  dateOptions,
  datingIn,
  idsIn,
  mistyped,
  placeIn,
  placeOptions,
  refuseBoth,
} from "./options.ts";
import {
  archivedSpace,
  badDate,
  badPlace,
  beingWritten,
  cannotChange,
  changedSinceRead,
  dailyPuzzle,
  notConnected,
  notSeen,
  shareUsedUp,
} from "./refusals.ts";

const several: Taken = {
  name: "id",
  does: "The item's id, or several with spaces between them.",
  many: true,
};

const iconOption: Option = {
  name: "icon",
  value: "name",
  does: "The icon beside its title, by a name from foyer help icons.",
};

const add: Command = {
  name: "add",
  kind: "change",
  does: "Adds a task, or something else that opens, such as a page or an event.",
  takes: {
    name: "title",
    does: "What it's called, in one line. A date in it is never read: say it with --date.",
    many: true,
  },
  options: [
    ...placeOptions.map((option) =>
      option.name === "in"
        ? { ...option, does: `${option.does} It's the Inbox if left out.` }
        : option,
    ),
    { name: "page", does: "Makes it a page, or an event with --date, instead of a task." },
    iconOption,
    ...dateOptions,
  ],
  examples: [
    {
      run: 'foyer item add "Buy candles" --in Home --date 2026-12-04',
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  - [ ] Buy candles · Fri 2026-12-04 · in Home

Added “Buy candles” to Home. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: "foyer item add Carol concert --page --in Home --icon music --date 2026-12-20 --time 18:00 --end-time 19:30",
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  ▸ Carol concert · Sun 2026-12-20, 18:00–19:30 · in Home · icon music

Added “Carol concert” to Home. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: 'foyer item add "Water the plants" --in Home --after 01a221a3-e983-7d28-a4b1-58e37c0f9d12 --repeat "FREQ=DAILY;INTERVAL=3" --after-tick',
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  - [ ] Water the plants · Wed 2026-12-02 · repeats every 3 days after it’s ticked · in Home

Added “Water the plants” to Home. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: "foyer item add Pack --before 01a221a3-e985-7a90-9e27-3b6df8c1504a --date 2026-12-24 --last-day 2026-12-25 --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Added “Pack” to Home"
  },
  "item": {
    "id": "01a221a3-fd24-7e15-8b72-c49a0d6f3518",
    "title": "Pack",
    "in": [
      {
        "id": "01a221a3-e980-7b1e-9a52-6f0c3d8e1b70",
        "title": "Home"
      }
    ],
    "shared": true,
    "task": true,
    "when": {
      "starts": "2026-12-24",
      "ends": "2026-12-25"
    }
  }
}`,
    },
  ],
  refusals: [
    badPlace,
    badDate,
    {
      when: "It's to go in the Budget",
      whatToDo: "Leave it. Only people change the plan, in the app.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["item set", "line add", "space list"],
  async run(given, on) {
    const { title, page, icon } = given;
    const asked = {
      title: String(title),
      ...placeIn(given, "item add"),
      ...(page ? { page: true } : {}),
      ...(typeof icon === "string" ? { icon } : {}),
      ...datingIn(given),
    } satisfies ItemServiceAddRequestJson;
    const json = await act<ItemServiceAddResponseJson>(on, "ItemService/Add", asked, {
      not_found: "foyer space list",
      failed_precondition: "foyer item add --help",
      invalid_argument: "foyer item add --help",
    });
    const { item = {}, action } = json;
    return { json, text: changeWords(itemChanged(item), action, item) };
  },
};

const set: Command = {
  name: "set",
  kind: "change",
  does: "Changes an item: its title, whether it's a task, its icon, when it is and how it repeats.",
  takes: { ...several, does: `${several.does} Only one with --title.` },
  options: [
    { name: "title", value: "words", does: "What to call it. It needs --was." },
    {
      name: "was",
      value: "words",
      does: "The title as you read it, so that nobody's change since is lost.",
    },
    { name: "task", does: "Makes it a task." },
    {
      name: "no-task",
      does: "Makes it something other than a task. It becomes a line when it's nothing more.",
    },
    iconOption,
    { name: "no-icon", does: "Takes its icon away." },
    ...dateOptions,
    { name: "no-date", does: "Takes its date away, and with it how it repeats." },
    { name: "no-time", does: "Takes its time away, and keeps its days." },
    { name: "no-repeat", does: "Stops it repeating, on the date it's on now." },
    {
      name: "only",
      value: "day",
      does: "Changes one date of something that repeats: the one on this day.",
    },
    {
      name: "from",
      value: "day",
      does: "Changes the date on this day and all later ones, which may become another item.",
    },
  ],
  examples: [
    {
      run: 'foyer item set 01a221a3-e988-72bd-a6c3-7f19e5d04b8a --title "Order a cake without nuts" --was "Order the cake"',
      answer: `01a221a3-e988-72bd-a6c3-7f19e5d04b8a  - [ ] Order a cake without nuts · Thu 2026-12-03 · in Home › Birthday party

Renamed “Order the cake” to “Order a cake without nuts”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item set 01a221a3-e988-72bd-a6c3-7f19e5d04b8a 01a221a3-e98a-7385-8e6b-b5f27a91d0c4 --date 2026-12-04 --time 10:00",
      answer: `01a221a3-e988-72bd-a6c3-7f19e5d04b8a  - [ ] Order the cake · Fri 2026-12-04, 10:00–11:00 · in Home › Birthday party
01a221a3-e98a-7385-8e6b-b5f27a91d0c4  - [ ] Buy milk · Fri 2026-12-04, 10:00–11:00 · in Inbox · only you see it

Moved 2 tasks to Friday.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item set 01a221a3-e983-7d28-a4b1-58e37c0f9d12 --only 2026-12-15 --date 2026-12-16",
      answer: `01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · Tue 2026-12-08 · repeats every Tuesday · in Home

Moved “Take the bins out” on Tue 15 Dec to Wed 16 Dec.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: 'foyer item set 01a221a3-e983-7d28-a4b1-58e37c0f9d12 --from 2026-12-22 --repeat "FREQ=WEEKLY;BYDAY=TU,FR"',
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  - [ ] Take the bins out · Tue 2026-12-22 · repeats every Tue and Fri · in Home

Changed “Take the bins out” from Tue 22 Dec on.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: 'foyer item set 01a221a3-e98a-7385-8e6b-b5f27a91d0c4 --icon milk --date 2026-12-03 --repeat "FREQ=WEEKLY" --after-tick',
      answer: `01a221a3-e98a-7385-8e6b-b5f27a91d0c4  - [ ] Buy milk · Thu 2026-12-03 · repeats every week after it’s ticked · in Inbox · only you see it · icon milk

Changed “Buy milk”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item set 01a221a3-e984-7639-8c5d-e07b14f6a93e --task --last-day 2026-12-06 --end-time 02:00",
      answer: `01a221a3-e984-7639-8c5d-e07b14f6a93e  - [ ] Birthday party · Sat 2026-12-05, 19:00 to Sun 2026-12-06, 02:00 · holds more · in Home

Changed “Birthday party”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item set 01a221a3-e984-7639-8c5d-e07b14f6a93e --no-time --no-icon",
      answer: `01a221a3-e984-7639-8c5d-e07b14f6a93e  ▸ Birthday party · Sat 2026-12-05 · holds more · in Home

Changed “Birthday party”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item set 01a221a3-e983-7d28-a4b1-58e37c0f9d12 --no-repeat",
      answer: `01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · Tue 2026-12-08 · in Home

Changed “Take the bins out”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item set 01a221a3-e988-72bd-a6c3-7f19e5d04b8a --no-task --no-date --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Changed “Order the cake”"
  },
  "rows": [
    {
      "line": {
        "id": "01a221a3-e988-72bd-a6c3-7f19e5d04b8a",
        "kind": "LINE_KIND_TEXT",
        "text": "Order the cake"
      }
    }
  ]
}`,
    },
  ],
  refusals: [
    notSeen,
    beingWritten,
    changedSinceRead,
    badDate,
    {
      when: "It gives a time to one date with --only, and the others have none",
      whatToDo: "Leave out --only, so that they all get it.",
    },
    {
      when: "It isn't on the day that --only or --from says",
      whatToDo: "See its dates with foyer calendar month. foyer help repeats says how they work.",
    },
    cannotChange,
    notConnected,
    shareUsedUp,
  ],
  related: ["item skip", "item move", "line set", "history undo"],
  async run(given, on) {
    const { title, was, task, icon, only, from } = given;
    const path = "item set";
    for (const name of ["task", "icon", "date", "time", "repeat"]) {
      refuseBoth(given, name, `no-${name}`, path);
    }
    refuseBoth(given, "only", "from", path);
    if (title !== undefined && was === undefined) {
      throw mistyped("--title needs --was, with the title as you read it.", path);
    }
    const ids = idsIn(given);
    const asked = {
      ids,
      ...(typeof title === "string" ? { title } : {}),
      ...(typeof was === "string" ? { was } : {}),
      ...(task || given["no-task"] ? { task: task === true } : {}),
      ...(icon || given["no-icon"] ? { icon: typeof icon === "string" ? icon : "" } : {}),
      ...datingIn(given),
      ...(typeof only === "string" ? { only } : {}),
      ...(typeof from === "string" ? { from } : {}),
    } satisfies ItemServiceSetRequestJson;
    const json = await act<ItemServiceSetResponseJson>(
      on,
      "ItemService/Set",
      asked,
      nextFor(path, ids),
    );
    return { json, text: changeWords((json.rows ?? []).map(rowElsewhere).join("\n"), json.action) };
  },
};

const skip: Command = {
  name: "skip",
  kind: "change",
  does: "Leaves out one date of something that repeats, which goes on after it.",
  takes: several,
  options: [{ name: "only", value: "day", does: "The day of the date to leave out." }],
  examples: [
    {
      run: "foyer item skip 01a221a3-e983-7d28-a4b1-58e37c0f9d12 --only 2026-12-08",
      answer: `01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · Tue 2026-12-15 · repeats every Tuesday · in Home

Skipped “Take the bins out” on Tuesday.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item skip 01a221a3-e983-7d28-a4b1-58e37c0f9d12 --only 2026-12-29 --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Skipped “Take the bins out” on Tue 29 Dec"
  },
  "items": [
    {
      "id": "01a221a3-e983-7d28-a4b1-58e37c0f9d12",
      "title": "Take the bins out",
      "in": [
        {
          "id": "01a221a3-e980-7b1e-9a52-6f0c3d8e1b70",
          "title": "Home"
        }
      ],
      "shared": true,
      "task": true,
      "when": {
        "starts": "2026-12-08"
      },
      "repeat": {
        "rule": "FREQ=WEEKLY;BYDAY=TU",
        "words": "every Tuesday"
      },
      "occurrence": "2026-12-08"
    }
  ]
}`,
    },
  ],
  refusals: [
    notSeen,
    {
      when: "It doesn't repeat, or isn't on that day",
      whatToDo: "See its dates with foyer calendar month. To drop it whole, use foyer item delete.",
    },
    cannotChange,
    notConnected,
    shareUsedUp,
  ],
  related: ["item set", "item delete", "calendar month"],
  async run(given, on) {
    const { only } = given;
    if (typeof only !== "string") throw mistyped("Say which date: --only <day>.", "item skip");
    const ids = idsIn(given);
    const json = await act<SkipResponseJson>(
      on,
      "ItemService/Skip",
      { ids, only } satisfies SkipRequestJson,
      nextFor("item skip", ids),
    );
    return { json, text: changeWords(itemsWords(json), json.action) };
  },
};

const notATask = {
  when: "It isn't a task, a habit, or a bill that's paid by hand",
  whatToDo: "Make it a task first with foyer item set and --task, if it should be one.",
};

const tick: Command = {
  name: "tick",
  kind: "change",
  does: "Ticks a task, a habit or a bill as done, by you.",
  takes: several,
  options: [
    {
      name: "only",
      value: "day",
      does: "The date to tick of something that repeats, or the day to tick a habit for, up to today. It's the one it's on now, or today for a habit, if left out.",
    },
  ],
  examples: [
    {
      run: "foyer item tick 01a221a3-e988-72bd-a6c3-7f19e5d04b8a 01a221a3-e985-7a90-9e27-3b6df8c1504a",
      answer: `01a221a3-e988-72bd-a6c3-7f19e5d04b8a  - [x] Order the cake · Thu 2026-12-03 · done by Sam · in Home › Birthday party
01a221a3-e985-7a90-9e27-3b6df8c1504a  - [x] Return the library books · Mon 2026-11-30 · done by Sam · in Home

Ticked 2 tasks.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item tick 01a221a3-e983-7d28-a4b1-58e37c0f9d12 --only 2026-12-08",
      answer: `01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · Tue 2026-12-15 · repeats every Tuesday · in Home

Ticked “Take the bins out”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item tick 01a221a3-e99b-70b5-92fc-e8a61d3c7f04 --only 2026-12-01",
      answer: `01a221a3-e99b-70b5-92fc-e8a61d3c7f04  - [x] Stretch · 4 weeks in a row · in Habits · only you see it

Ticked “Stretch” for Tue 1 Dec.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
  ],
  refusals: [
    notSeen,
    notATask,
    dailyPuzzle,
    {
      when: "It's a habit, and the day is still to come",
      whatToDo: "Tick it once that day is here.",
    },
    archivedSpace,
    notConnected,
    shareUsedUp,
  ],
  related: ["item untick", "habit list", "calendar today", "history undo"],
  async run(given, on) {
    const ids = idsIn(given);
    const asked = { ids, ...onlyIn(given) } satisfies TickRequestJson;
    const next = nextFor("item tick", ids);
    const json = await act<TickResponseJson>(on, "ItemService/Tick", asked, next);
    return { json, text: changeWords(itemsWords(json), json.action) };
  },
};

const untick: Command = {
  name: "untick",
  kind: "change",
  does: "Takes the tick off a task, a habit or a bill, whoever ticked it.",
  takes: several,
  options: [
    {
      name: "only",
      value: "day",
      does: "The date to untick of something that repeats, or the day for a habit. It's the last one ticked, or today for a habit, if left out.",
    },
  ],
  examples: [
    {
      run: "foyer item untick 01a221a3-e988-72bd-a6c3-7f19e5d04b8a",
      answer: `01a221a3-e988-72bd-a6c3-7f19e5d04b8a  - [ ] Order the cake · Thu 2026-12-03 · in Home › Birthday party

Unticked “Order the cake”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item untick 01a221a3-e983-7d28-a4b1-58e37c0f9d12 --only 2026-12-08 --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:32:00Z",
    "what": "Unticked “Take the bins out”"
  },
  "items": [
    {
      "id": "01a221a3-e983-7d28-a4b1-58e37c0f9d12",
      "title": "Take the bins out",
      "in": [
        {
          "id": "01a221a3-e980-7b1e-9a52-6f0c3d8e1b70",
          "title": "Home"
        }
      ],
      "shared": true,
      "task": true,
      "when": {
        "starts": "2026-12-08"
      },
      "repeat": {
        "rule": "FREQ=WEEKLY;BYDAY=TU",
        "words": "every Tuesday"
      },
      "occurrence": "2026-12-08"
    }
  ]
}`,
    },
  ],
  refusals: [notSeen, notATask, dailyPuzzle, archivedSpace, notConnected, shareUsedUp],
  related: ["item tick", "item show"],
  async run(given, on) {
    const ids = idsIn(given);
    const asked = { ids, ...onlyIn(given) } satisfies UntickRequestJson;
    const next = nextFor("item untick", ids);
    const json = await act<UntickResponseJson>(on, "ItemService/Untick", asked, next);
    return { json, text: changeWords(itemsWords(json), json.action) };
  },
};

const move: Command = {
  name: "move",
  kind: "change",
  does: "Moves an item up or down, into another item, out of one, or to a space.",
  takes: { ...several, does: `${several.does} They go one after another, in this order.` },
  options: placeOptions,
  examples: [
    {
      run: "foyer item move 01a221a3-e98a-7385-8e6b-b5f27a91d0c4 --in Home",
      answer: `01a221a3-e98a-7385-8e6b-b5f27a91d0c4  - [ ] Buy milk · in Home

Moved “Buy milk” to Home. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item move 01a221a3-e985-7a90-9e27-3b6df8c1504a 01a221a3-e98a-7385-8e6b-b5f27a91d0c4 --in 01a221a3-e984-7639-8c5d-e07b14f6a93e --after 01a221a3-e988-72bd-a6c3-7f19e5d04b8a",
      answer: `01a221a3-e985-7a90-9e27-3b6df8c1504a  - [ ] Return the library books · Mon 2026-11-30 · late · in Home › Birthday party
01a221a3-e98a-7385-8e6b-b5f27a91d0c4  - [ ] Buy milk · in Home › Birthday party

Moved 2 tasks to Birthday party. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item move 01a221a3-e985-7a90-9e27-3b6df8c1504a --before 01a221a3-e983-7d28-a4b1-58e37c0f9d12 --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Moved “Return the library books” in Home"
  },
  "items": [
    {
      "id": "01a221a3-e985-7a90-9e27-3b6df8c1504a",
      "title": "Return the library books",
      "in": [
        {
          "id": "01a221a3-e980-7b1e-9a52-6f0c3d8e1b70",
          "title": "Home"
        }
      ],
      "shared": true,
      "task": true,
      "late": true,
      "when": {
        "starts": "2026-11-30"
      }
    }
  ]
}`,
    },
  ],
  refusals: [
    notSeen,
    badPlace,
    {
      when: "It would go inside itself, or beside itself",
      whatToDo: "Name another place with --in, --before or --after.",
    },
    cannotChange,
    notConnected,
    shareUsedUp,
  ],
  related: ["line move", "space list", "history undo"],
  async run(given, on) {
    const ids = idsIn(given);
    const place = placeIn(given, "item move");
    if (Object.keys(place).length === 0) {
      throw mistyped("Say where it goes with --in, --before or --after.", "item move");
    }
    const asked = { ids, ...place } satisfies ItemServiceMoveRequestJson;
    const json = await act<ItemServiceMoveResponseJson>(on, "ItemService/Move", asked, {
      ...nextFor("item move", ids),
      not_found: "foyer item search --help",
    });
    return { json, text: changeWords(itemsWords(json), json.action, json.items?.[0] ?? {}) };
  },
};

const remove: Command = {
  name: "delete",
  kind: "change",
  does: "Deletes an item with everything inside it.",
  takes: several,
  options: [],
  examples: [
    {
      run: "foyer item delete 01a221a3-e98a-7385-8e6b-b5f27a91d0c4",
      answer: `Deleted “Buy milk”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer item delete 01a221a3-e988-72bd-a6c3-7f19e5d04b8a 01a221a3-e985-7a90-9e27-3b6df8c1504a --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Deleted 2 tasks"
  }
}`,
    },
  ],
  refusals: [
    notSeen,
    { ...beingWritten, when: "Someone is writing in it, or in something inside it" },
    {
      when: "It's a habit",
      whatToDo: "Delete it with foyer habit delete, which can keep the days it was done.",
    },
    {
      when: "The id is a space's",
      whatToDo: "Leave it. Only people archive or delete a space, in the app.",
    },
    cannotChange,
    notConnected,
    shareUsedUp,
  ],
  related: ["item skip", "line delete", "history undo"],
  async run(given, on) {
    const ids = idsIn(given);
    const asked = { ids } satisfies ItemServiceDeleteRequestJson;
    const next = nextFor("item delete", ids);
    const json = await act<ItemServiceDeleteResponseJson>(on, "ItemService/Delete", asked, next);
    return { json, text: changeWords("", json.action) };
  },
};

/** The commands that change items. */
export const itemChanges: readonly Command[] = [add, set, skip, tick, untick, move, remove];

function nextFor(path: string, ids: readonly string[]): Next {
  return {
    not_found: "foyer item search --help",
    failed_precondition: ids.length === 1 ? `foyer item show ${ids[0]}` : `foyer ${path} --help`,
    invalid_argument: `foyer ${path} --help`,
  };
}

function onlyIn({ only }: { only?: string | true }): { only?: string } {
  return typeof only === "string" ? { only } : {};
}

function itemsWords({ items = [] }: Pick<TickResponseJson, "items">): string {
  return items.map(itemElsewhere).join("\n");
}

function rowElsewhere({ item, line }: RowJson): string {
  return line ? lineWords(line) : itemChanged(item ?? {});
}
