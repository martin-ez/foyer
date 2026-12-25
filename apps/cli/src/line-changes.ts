import type {
  AddPictureRequestJson,
  AddPictureResponseJson,
  ConvertRequestJson,
  ConvertResponseJson,
  LineServiceAddRequestJson,
  LineServiceAddResponseJson,
  LineServiceDeleteRequestJson,
  LineServiceDeleteResponseJson,
  LineServiceMoveRequestJson,
  LineServiceMoveResponseJson,
  LineServiceSetRequestJson,
  LineServiceSetResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/line_pb";
import type { Next } from "./api.ts";
import { act, changeWords } from "./changing.ts";
import type { Answer, Command, Given, Taken } from "./command.ts";
import { itemElsewhere, rowsWords } from "./describe-items.ts";
import { idsIn, mistyped, placeIn, placeOptions, refuseBoth, said, textIn } from "./options.ts";
import { fileIn, sendPicture } from "./picture.ts";
import {
  badPlace,
  beingWritten,
  cannotChange,
  changedSinceRead,
  notConnected,
  notSeen,
  shareUsedUp,
} from "./refusals.ts";
import type { Surroundings } from "./surroundings.ts";

const several: Taken = {
  name: "id",
  does: "The line's id, or several with spaces between them.",
  many: true,
};

const kinds = {
  text: "LINE_KIND_TEXT",
  heading: "LINE_KIND_HEADING",
  "small-heading": "LINE_KIND_SMALL_HEADING",
  bullet: "LINE_KIND_BULLET",
  number: "LINE_KIND_NUMBER",
} as const;

const add: Command = {
  name: "add",
  kind: "change",
  does: "Writes one line in a document, a whole Markdown text with --file, or adds a picture.",
  takes: {
    name: "text",
    does: "What to write, as Markdown: “## ” starts a heading, “- ” a bullet, “1. ” a number and “- [ ] ” a task. Left out with --file and --picture.",
    many: true,
    optional: true,
  },
  options: [
    ...placeOptions.map((option) =>
      option.name === "in"
        ? { ...option, does: `${option.does} It's the Inbox if left out.` }
        : option,
    ),
    {
      name: "file",
      value: "file",
      does: "A Markdown text to write, up to 500 lines, or - for what's piped in.",
    },
    {
      name: "picture",
      value: "file",
      does: "A picture to add, or - for what's piped in. It's made smaller, and where and when it was taken is left out.",
    },
    {
      name: "caption",
      value: "words",
      does: "With --picture, what to say under it, in one line of Markdown.",
    },
  ],
  examples: [
    {
      run: 'foyer line add "- Candles, **not** scented" --in 01a221a3-e984-7639-8c5d-e07b14f6a93e',
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  - Candles, **not** scented

Added “Candles, not scented” to Birthday party. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: "foyer line add --file plan.md --in 01a221a3-e984-7639-8c5d-e07b14f6a93e --before 01a221a3-e990-705b-8a3f-d6c91e4b7f02",
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  ## Plan
01a221a3-fd24-7e15-8b72-c49a0d6f3518  - [ ] Blow up the balloons
01a221a3-fd25-7d03-a6f8-1b7e92c4d05a  Cake at eight, with **six** candles

Added 3 lines to Birthday party. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd26-74ea-93b1-70d5c8e2fa69`,
    },
    {
      run: 'foyer line add "Ask for the [Blue scarf](item:01a221a3-e989-7f06-9b84-0d3c6ea7f251)" --after 01a221a3-e991-7e87-9c10-4fb2a58d63e1 --json',
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Added “Ask for the Blue scarf” to Birthday party"
  },
  "rows": [
    {
      "line": {
        "id": "01a221a3-fd24-7e15-8b72-c49a0d6f3518",
        "kind": "LINE_KIND_TEXT",
        "text": "Ask for the [Blue scarf](item:01a221a3-e989-7f06-9b84-0d3c6ea7f251)"
      }
    }
  ],
  "in": {
    "id": "01a221a3-e984-7639-8c5d-e07b14f6a93e",
    "title": "Birthday party"
  },
  "shared": true
}`,
    },
    {
      run: 'foyer line add --picture cake.jpg --caption "This is the **cake**" --in 01a221a3-e984-7639-8c5d-e07b14f6a93e',
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  ![This is the **cake**] · picture of 1024 × 768

Added a picture to Birthday party. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
  ],
  refusals: [
    badPlace,
    {
      when: "There's nothing to write, or more than 500 lines or 100,000 characters",
      whatToDo: "Write a long text in parts. Nothing was written.",
    },
    {
      when: "It links to an item that nobody showed you",
      whatToDo: "Link with [words](item:id) only to what foyer item search finds.",
    },
    { when: "The file can't be read", whatToDo: "Check its name and the folder you're in." },
    {
      when: "The file isn't a picture, or this computer has no ImageMagick and isn't a Mac",
      whatToDo: "Do what the refusal says. Nothing was added.",
    },
    {
      when: "The household's pictures take all the room there is for them",
      whatToDo: "Stop, and say so. foyer household usage says how much they take.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["line set", "item add", "item show"],
  async run(given, on) {
    const { text, file, picture, caption } = given;
    if ([text, file, picture].filter((each) => each !== undefined).length > 1) {
      throw mistyped("Give one of what to write, --file and --picture.", "line add");
    }
    if (typeof picture === "string") return addPicture(given, picture, on);
    if (caption !== undefined) throw mistyped("--caption goes with --picture.", "line add");
    const asked = {
      markdown: await markdownIn(given, on),
      ...placeIn(given, "line add"),
    } satisfies LineServiceAddRequestJson;
    const json = await act<LineServiceAddResponseJson>(on, "LineService/Add", asked, nextForAdding);
    return { json, text: changeWords(rowsWords(json.rows ?? []), json.action, json) };
  },
};

const set: Command = {
  name: "set",
  kind: "change",
  does: "Changes the words of a line, what kind of line it is, or what a picture's caption says.",
  takes: { ...several, does: `${several.does} Only one with --text or --caption.` },
  options: [
    { name: "text", value: "words", does: "What it says now, as Markdown. It needs --was." },
    {
      name: "was",
      value: "words",
      does: "What it said when you read it, so that nobody's change since is lost.",
    },
    {
      name: "caption",
      value: "words",
      does: 'What a picture says under it, as Markdown, or "" for nothing. It needs --was when it says something already.',
    },
    {
      name: "kind",
      value: "kind",
      does: "What kind of line it is: text, heading, small-heading, bullet or number.",
      oneOf: Object.keys(kinds),
    },
  ],
  examples: [
    {
      run: 'foyer line set 01a221a3-e991-7e87-9c10-4fb2a58d63e1 --text "Nothing with nuts, for Alex" --was "Something **without nuts** for Alex"',
      answer: `01a221a3-e991-7e87-9c10-4fb2a58d63e1  - Nothing with nuts, for Alex

Changed “Something without nuts for Alex”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer line set 01a221a3-e991-7e87-9c10-4fb2a58d63e1 01a221a3-e992-7492-b7d4-81e6f03c9a5d --kind number",
      answer: `01a221a3-e991-7e87-9c10-4fb2a58d63e1  1. Something **without nuts** for Alex
01a221a3-e992-7492-b7d4-81e6f03c9a5d  2. Bring the [Blue scarf](item:01a221a3-e989-7f06-9b84-0d3c6ea7f251)

Changed 2 lines in Birthday party.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: 'foyer line set 01a221a3-e993-7db6-a2f8-5c097be41d36 --caption "Last year’s cake, by Alex" --was "Last year’s cake"',
      answer: `01a221a3-e993-7db6-a2f8-5c097be41d36  ![Last year’s cake, by Alex] · picture of 1600 × 1200 · words in the picture: “Happy birthday / Alex”

Changed “Last year’s cake”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
  ],
  refusals: [
    notSeen,
    beingWritten,
    changedSinceRead,
    {
      when: "It's a picture and --kind is given, or the id is an item's",
      whatToDo: "Change an item with foyer item set. A picture is only ever a picture.",
    },
    {
      when: "It links to something you can't see",
      whatToDo: "Leave its words, since the link would be lost. Write another line beside it.",
    },
    cannotChange,
    notConnected,
    shareUsedUp,
  ],
  related: ["line convert", "item set", "history undo"],
  async run(given, on) {
    refuseBoth(given, "text", "caption", "line set");
    const [text, caption, was] = ["text", "caption", "was"].map((name) => textIn(given, name));
    if (text !== undefined && was === undefined) {
      throw mistyped("--text needs --was, with what the line said when you read it.", "line set");
    }
    const asked = {
      ids: idsIn(given),
      ...said({
        text: text ?? caption,
        was: caption === undefined ? was : (was ?? ""),
        kind: kinds[given.kind as keyof typeof kinds],
      }),
    } satisfies LineServiceSetRequestJson;
    const next = nextFor("line set");
    const json = await act<LineServiceSetResponseJson>(on, "LineService/Set", asked, next);
    const now = rowsWords((json.lines ?? []).map((line) => ({ line })));
    return { json, text: changeWords(now, json.action) };
  },
};

const convert: Command = {
  name: "convert",
  kind: "change",
  does: "Turns a line into a page that opens, or into a task, with the same id.",
  takes: several,
  options: [{ name: "task", does: "Makes it a task." }],
  examples: [
    {
      run: "foyer line convert 01a221a3-e991-7e87-9c10-4fb2a58d63e1 --task",
      answer: `01a221a3-e991-7e87-9c10-4fb2a58d63e1  - [ ] Something without nuts for Alex · in Home › Birthday party

Made “Something without nuts for Alex” a task.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer line convert 01a221a3-e990-705b-8a3f-d6c91e4b7f02 --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Made “Food” a page"
  },
  "items": [
    {
      "id": "01a221a3-e990-705b-8a3f-d6c91e4b7f02",
      "title": "Food",
      "in": [
        {
          "id": "01a221a3-e980-7b1e-9a52-6f0c3d8e1b70",
          "title": "Home"
        },
        {
          "id": "01a221a3-e984-7639-8c5d-e07b14f6a93e",
          "title": "Birthday party"
        }
      ],
      "shared": true
    }
  ]
}`,
    },
  ],
  refusals: [
    notSeen,
    beingWritten,
    {
      when: "It's a picture, or an item already",
      whatToDo: "Change an item with foyer item set. A picture stays as it is.",
    },
    cannotChange,
    notConnected,
    shareUsedUp,
  ],
  related: ["item set", "item show", "history undo"],
  async run(given, on) {
    const asked = {
      ids: idsIn(given),
      ...(given.task ? { task: true } : {}),
    } satisfies ConvertRequestJson;
    const next = nextFor("line convert");
    const json = await act<ConvertResponseJson>(on, "LineService/Convert", asked, next);
    return {
      json,
      text: changeWords((json.items ?? []).map(itemElsewhere).join("\n"), json.action),
    };
  },
};

const move: Command = {
  name: "move",
  kind: "change",
  does: "Moves a line up or down, or to another document, and a heading with all that's under it, smaller headings too.",
  takes: { ...several, does: `${several.does} They go one after another, in this order.` },
  options: placeOptions,
  examples: [
    {
      run: "foyer line move 01a221a3-e991-7e87-9c10-4fb2a58d63e1 --after 01a221a3-e990-705b-8a3f-d6c91e4b7f02",
      answer: `01a221a3-e991-7e87-9c10-4fb2a58d63e1  - Something **without nuts** for Alex

Moved “Something without nuts for Alex” in Birthday party. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer line move 01a221a3-e992-7492-b7d4-81e6f03c9a5d 01a221a3-e993-7db6-a2f8-5c097be41d36 --in Presents",
      answer: `01a221a3-e992-7492-b7d4-81e6f03c9a5d  Bring the [Blue scarf](item:01a221a3-e989-7f06-9b84-0d3c6ea7f251)
01a221a3-e993-7db6-a2f8-5c097be41d36  ![Last year’s cake] · picture of 1600 × 1200 · words in the picture: “Happy birthday / Alex”

Moved 2 lines to Presents. Seen only by you.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer line move 01a221a3-e993-7db6-a2f8-5c097be41d36 --before 01a221a3-e992-7492-b7d4-81e6f03c9a5d --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Moved “Last year’s cake” in Birthday party"
  },
  "rows": [
    {
      "line": {
        "id": "01a221a3-e993-7db6-a2f8-5c097be41d36",
        "kind": "LINE_KIND_PICTURE",
        "text": "Last year’s cake",
        "picture": {
          "width": 1600,
          "height": 1200,
          "words": "Happy birthday\\nAlex"
        }
      }
    }
  ],
  "in": {
    "id": "01a221a3-e984-7639-8c5d-e07b14f6a93e",
    "title": "Birthday party"
  },
  "shared": true
}`,
    },
  ],
  refusals: [notSeen, badPlace, cannotChange, notConnected, shareUsedUp],
  related: ["item move", "item show", "history undo"],
  async run(given, on) {
    const place = placeIn(given, "line move");
    if (Object.keys(place).length === 0) {
      throw mistyped("Say where it goes with --in, --before or --after.", "line move");
    }
    const asked = { ids: idsIn(given), ...place } satisfies LineServiceMoveRequestJson;
    const next = nextFor("line move");
    const json = await act<LineServiceMoveResponseJson>(on, "LineService/Move", asked, next);
    return { json, text: changeWords(rowsWords(json.rows ?? []), json.action, json) };
  },
};

const remove: Command = {
  name: "delete",
  kind: "change",
  does: "Deletes a line, or a picture.",
  takes: several,
  options: [],
  examples: [
    {
      run: "foyer line delete 01a221a3-e991-7e87-9c10-4fb2a58d63e1",
      answer: `Deleted “Something without nuts for Alex”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer line delete 01a221a3-e991-7e87-9c10-4fb2a58d63e1 01a221a3-e992-7492-b7d4-81e6f03c9a5d --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Deleted 2 lines from Birthday party"
  }
}`,
    },
  ],
  refusals: [notSeen, beingWritten, cannotChange, notConnected, shareUsedUp],
  related: ["item delete", "line set", "history undo"],
  async run(given, on) {
    const asked = { ids: idsIn(given) } satisfies LineServiceDeleteRequestJson;
    const next = nextFor("line delete");
    const json = await act<LineServiceDeleteResponseJson>(on, "LineService/Delete", asked, next);
    return { json, text: changeWords("", json.action) };
  },
};

/** The commands that write and change lines. */
export const lineChanges: readonly Command[] = [add, set, convert, move, remove];

function nextFor(path: string): Next {
  return {
    not_found: "foyer item show --help",
    failed_precondition: `foyer ${path} --help`,
    invalid_argument: `foyer ${path} --help`,
  };
}

const nextForAdding: Next = {
  not_found: "foyer space list",
  failed_precondition: "foyer line add --help",
  invalid_argument: "foyer line add --help",
  resource_exhausted: "foyer household usage",
};

async function addPicture(given: Given, file: string, on: Surroundings): Promise<Answer> {
  const place = placeIn(given, "line add");
  const pictureId = await sendPicture(on, file, nextForAdding);
  const caption = textIn(given, "caption") ?? "";
  const asked = { ...place, pictureId, caption } satisfies AddPictureRequestJson;
  const method = "LineService/AddPicture";
  const json = await act<AddPictureResponseJson>(on, method, asked, nextForAdding);
  const now = rowsWords(json.line ? [{ line: json.line }] : []);
  return { json, text: changeWords(now, json.action, json) };
}

async function markdownIn({ text, file }: Given, on: Surroundings): Promise<string> {
  if (typeof text === "string") return text;
  if (typeof file === "string") return new TextDecoder().decode(await fileIn(on, file));
  throw mistyped(
    "Say what to write: foyer line add <text>, --file <file> or --picture <file>.",
    "line add",
  );
}
