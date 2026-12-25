import type {
  GetPictureRequestJson,
  GetPictureResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/line_pb";
import { call } from "./api.ts";
import type { Command, Root } from "./command.ts";
import { Failure } from "./failure.ts";
import { lineChanges } from "./line-changes.ts";
import { notConnected, shareUsedUp } from "./refusals.ts";

const download: Command = {
  name: "download",
  kind: "computer",
  does: "Saves the picture that a line shows, as a JPEG.",
  takes: { name: "id", does: "The line's id, as foyer item show gives it beside the picture." },
  options: [
    {
      name: "to",
      value: "file",
      does: "The file to save it as. It's the line's id, in this folder, if left out.",
    },
  ],
  examples: [
    {
      run: "foyer line download 01a221a3-e993-7db6-a2f8-5c097be41d36 --to party.jpg",
      answer: `Saved as party.jpg, 1600 × 1200.`,
    },
    {
      run: "foyer line download 01a221a3-e993-7db6-a2f8-5c097be41d36 --json",
      answer: `{
  "file": "01a221a3-e993-7db6-a2f8-5c097be41d36.jpg",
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
}`,
    },
  ],
  refusals: [
    {
      when: "No line has that id, or only someone else sees it",
      whatToDo: "Open the document it's in with foyer item show, which gives each line's id.",
    },
    { when: "The line isn't a picture", whatToDo: "Its words are all it has." },
    {
      when: "The picture is still on its way from the device that added it",
      whatToDo: "Try again once that device is online.",
    },
    {
      when: "There's already a file by that name, or it can't be written",
      whatToDo: "Choose another with --to. Nothing is ever written over.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["item show", "space show"],
  async run({ id, to }, on) {
    const asked = { lineId: String(id) } satisfies GetPictureRequestJson;
    const { line, jpeg = "" } = await call<GetPictureResponseJson>(
      on,
      "LineService/GetPicture",
      asked,
      {
        not_found: "foyer line download --help",
        failed_precondition: "foyer line download --help",
      },
    );
    const file = typeof to === "string" ? to : `${line?.id}.jpg`;
    const bytes = Uint8Array.from(atob(jpeg), (letter) => letter.charCodeAt(0));
    let isSaved: boolean;
    try {
      isSaved = await on.saveNew(file, bytes);
    } catch (error) {
      const why = error instanceof Error ? error.message : error;
      throw notSaved(`The picture couldn't be saved as ${file}: ${why}`);
    }
    if (!isSaved) throw notSaved(`There's already a file at ${file}. Choose another with --to.`);
    const { width, height } = line?.picture ?? {};
    return { json: { file, line }, text: `Saved as ${file}, ${width} × ${height}.` };
  },
};

/** The lines of documents that aren't items. */
export const line: Root = {
  name: "line",
  does: "Writes, changes and moves the lines of documents.",
  about: `Documents are made of lines: text, headings, bullets, numbers and pictures. Each has an id, which foyer item show and foyer space show give beside it. foyer help documents says how to write them.

One person writes in a line at a time. While someone does, the line's words can't be changed from here, and the refusal says who it is. What you write appears whole, and never keeps anyone from a line.

A task or a page is an item, which foyer item set changes.`,
  commands: [...lineChanges, download],
};

function notSaved(message: string): Failure {
  return new Failure("refused", message, "foyer line download --help");
}
