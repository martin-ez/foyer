import type {
  ItemServiceGetRequestJson,
  ItemServiceGetResponseJson,
  SearchRequestJson,
  SearchResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/item_pb";
import { call } from "./api.ts";
import type { Command, Root } from "./command.ts";
import { documentWords, itemElsewhere, lineWords, sections } from "./describe-items.ts";
import { itemChanges } from "./item-changes.ts";
import { limitIn } from "./options.ts";
import { notConnected, shareUsedUp } from "./refusals.ts";

const search: Command = {
  name: "search",
  kind: "look",
  does: "Finds what has some words, or means something close to them, best first.",
  takes: {
    name: "words",
    does: "What to look for: words, or a question. At least 2 letters.",
    many: true,
  },
  options: [
    { name: "limit", value: "number", does: "The most to find, up to 50. It's 10 if left out." },
  ],
  examples: [
    {
      run: "foyer item search cake",
      answer: `01a221a3-e988-72bd-a6c3-7f19e5d04b8a  - [ ] Order the cake · Thu 2026-12-03 · in Home › Birthday party

01a221a3-e984-7639-8c5d-e07b14f6a93e  ▸ Birthday party · Sat 2026-12-05, 19:00–23:00 · holds more · in Home
01a221a3-e993-7db6-a2f8-5c097be41d36  ![Last year’s cake] · picture of 1600 × 1200 · words in the picture: “Happy birthday / Alex”`,
    },
    {
      run: "foyer item search party --limit 1",
      answer: `01a221a3-e984-7639-8c5d-e07b14f6a93e  ▸ Birthday party · Sat 2026-12-05, 19:00–23:00 · holds more · in Home

There's more. Ask for it with a higher --limit, up to 50.`,
    },
  ],
  refusals: [
    {
      when: "The words have fewer than 2 letters, or the limit isn't from 1 to 50",
      whatToDo: "Nothing was looked for. Run it again with other words or another limit.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["item show", "space list"],
  async run(given, on) {
    const limit = limitIn(given, 50, "item search");
    const asked = { words: String(given.words), limit } satisfies SearchRequestJson;
    const json = await call<SearchResponseJson>(on, "ItemService/Search", asked, {
      invalid_argument: "foyer item search --help",
    });
    const { results = [], more, wordsOnly } = json;
    const found = results.map(({ item = {}, line }) =>
      [itemElsewhere(item), ...(line ? [lineWords(line)] : [])].join("\n"),
    );
    return {
      json,
      text: sections(
        ...(found.length > 0 ? found : ["Nothing found."]),
        more && "There's more. Ask for it with a higher --limit, up to 50.",
        wordsOnly &&
          "This time, Foyer could only look for the words themselves, not what they mean. Try other words for the same thing.",
      ),
    };
  },
};

const show: Command = {
  name: "show",
  kind: "look",
  does: "Opens an item: what it is, what it holds and what links to it.",
  takes: { name: "id", does: "The item's id, as other commands show it." },
  options: [],
  examples: [
    {
      run: "foyer item show 01a221a3-e984-7639-8c5d-e07b14f6a93e",
      answer: `# Birthday party
Id: 01a221a3-e984-7639-8c5d-e07b14f6a93e
In: Home
Seen by: everyone in the household
When: Sat 2026-12-05, 19:00–23:00

01a221a3-e990-705b-8a3f-d6c91e4b7f02  ## Food
01a221a3-e988-72bd-a6c3-7f19e5d04b8a  - [ ] Order the cake · Thu 2026-12-03
01a221a3-e991-7e87-9c10-4fb2a58d63e1  - Something **without nuts** for Alex
01a221a3-e992-7492-b7d4-81e6f03c9a5d  Bring the [Blue scarf](item:01a221a3-e989-7f06-9b84-0d3c6ea7f251)
01a221a3-e993-7db6-a2f8-5c097be41d36  ![Last year’s cake] · picture of 1600 × 1200 · words in the picture: “Happy birthday / Alex”`,
    },
    {
      run: "foyer item show 01a221a3-e983-7d28-a4b1-58e37c0f9d12 --json",
      answer: `{
  "document": {
    "item": {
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
  }
}`,
    },
  ],
  refusals: [
    {
      when: "Nothing has that id, or only someone else sees it",
      whatToDo: "Find it with foyer item search. Nothing tells which of the two it is.",
    },
    {
      when: "The id is a line's",
      whatToDo: "Open the item the line is in, whose id it gives.",
    },
    { when: "The id is the Budget's", whatToDo: "Open it with foyer budget show." },
    notConnected,
    shareUsedUp,
  ],
  related: ["item search", "space show", "line download"],
  async run({ id }, on) {
    const asked = { id: String(id) } satisfies ItemServiceGetRequestJson;
    const json = await call<ItemServiceGetResponseJson>(on, "ItemService/Get", asked, {
      not_found: "foyer item search --help",
      failed_precondition: "foyer budget show",
    });
    return { json, text: documentWords(json.document ?? {}) };
  },
};

/** Everything in Foyer that opens: tasks, pages, events and bills. */
export const item: Root = {
  name: "item",
  does: "Finds, opens and changes tasks, pages, events and bills.",
  about: `A task, a page, an event and a bill are all items. Any item can have a date, and be ticked if it's a task, and each one is a document that holds lines and other items. foyer help documents says how they read here.

An item is added with foyer item add, and everything about it is changed with foyer item set and an option. Its lines are written with foyer line add. A command that takes several ids does the same to all of them at once, or to none when one of them can't. foyer help undo says how to take something back.

To find something, search for it, or open the space it's in with foyer space show. A search goes through everything you can see, also what's done, only yours or archived, which comes last. For about an hour after something is written, only its words find it, not what it means.`,
  commands: [search, show, ...itemChanges],
};
