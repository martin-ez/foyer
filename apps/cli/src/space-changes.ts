import type { ItemJson } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import type {
  ArchiveRequestJson,
  ArchiveResponseJson,
  RequestShareRequestJson,
  RequestShareResponseJson,
  RestoreRequestJson,
  RestoreResponseJson,
  SpaceServiceAddRequestJson,
  SpaceServiceAddResponseJson,
  SpaceServiceMoveRequestJson,
  SpaceServiceMoveResponseJson,
  SpaceServiceSetRequestJson,
  SpaceServiceSetResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/space_pb";
import { call, type Next } from "./api.ts";
import { act, changeWords } from "./changing.ts";
import type { Command, Option, Taken } from "./command.ts";
import { besideId, detailed, sections } from "./describe-items.ts";
import { eitherOf, mistyped, refuseBoth, said, textIn } from "./options.ts";
import { noSpace, notConnected, shareUsedUp } from "./refusals.ts";

const taken: Taken = {
  name: "space",
  does: "The space's name or id, as foyer space list gives them.",
  many: true,
};

const colourOption: Option = {
  name: "colour",
  value: "name",
  does: "Its colour: terracotta, sage, berry, slate, ochre, plum, teal or moss.",
};

const iconOption: Option = {
  name: "icon",
  value: "name",
  does: "The icon beside its name, by a name from foyer help icons.",
};

const add: Command = {
  name: "add",
  kind: "change",
  does: "Makes a space, which only you see until you share it.",
  takes: { name: "name", does: "What it's called, in one line.", many: true },
  options: [
    {
      ...colourOption,
      does: `${colourOption.does} It's one that no other space has if left out, while there is one.`,
    },
    iconOption,
  ],
  examples: [
    {
      run: "foyer space add Garden",
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  ▸ Garden · only you see it · terracotta

Made the space “Garden”. Seen only by you.
It can't be undone, since a space is never deleted. Put it away with foyer space archive.`,
    },
    {
      run: 'foyer space add "Summer trip" --colour teal --icon tent --json',
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Made the space “Summer trip”"
  },
  "space": {
    "id": "01a221a3-fd24-7e15-8b72-c49a0d6f3518",
    "title": "Summer trip",
    "icon": "tent",
    "space": {
      "kind": "SPACE_KIND_ORDINARY",
      "colour": "teal"
    }
  }
}`,
    },
  ],
  refusals: [
    {
      when: "The name is empty or too long, or no colour is called that",
      whatToDo: "Do what the refusal says. A name that another space has gets a number after it.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["space share", "space set", "line add"],
  async run(given, on) {
    const asked = {
      name: String(given.name),
      ...said({ colour: textIn(given, "colour"), icon: textIn(given, "icon") }),
    } satisfies SpaceServiceAddRequestJson;
    const json = await act<SpaceServiceAddResponseJson>(on, "SpaceService/Add", asked, {
      invalid_argument: "foyer space add --help",
    });
    const made = `${json.action?.what}. Seen only by you.\nIt can't be undone, since a space is never deleted. Put it away with foyer space archive.`;
    return { json, text: sections(changedSpace(json.space), made) };
  },
};

const set: Command = {
  name: "set",
  kind: "change",
  does: "Changes a space's name, colour or icon, or whether it shows its done tasks.",
  takes: taken,
  options: [
    { name: "name", value: "name", does: "What to call it." },
    colourOption,
    iconOption,
    { name: "no-icon", does: "Takes its icon away." },
    { name: "show-done", does: "Shows its done tasks, to everyone who sees it." },
    { name: "hide-done", does: "Leaves out its done tasks some time after they're done." },
  ],
  examples: [
    {
      run: 'foyer space set Presents --name "Christmas presents" --colour plum --icon gift',
      answer: `01a221a3-e981-74c7-8f13-a2d95b60e4c8  ▸ Christmas presents · only you see it · plum · icon gift

Changed the space “Presents”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer space set Home --hide-done --no-icon",
      answer: `01a221a3-e980-7b1e-9a52-6f0c3d8e1b70  ▸ Home · everyone sees it · moss · leaves out its done tasks

Changed the space “Home”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer space set Home --show-done",
      answer: `01a221a3-e980-7b1e-9a52-6f0c3d8e1b70  ▸ Home · everyone sees it · moss

Nothing changed, since it was like that already.`,
    },
  ],
  refusals: [
    noSpace,
    {
      when: "Another space you see is called that, or no colour is",
      whatToDo: "Choose another. Nothing was changed.",
    },
    {
      when: "It's the Inbox, or it's the Budget and more than its colour would change",
      whatToDo: "Leave it. The two are always there, under their own names.",
    },
    {
      when: "It's archived",
      whatToDo: "Leave it, or bring it back with foyer space restore if you were asked to.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["space list", "space move", "history undo"],
  async run(given, on) {
    refuseBoth(given, "icon", "no-icon", "space set");
    const asked = {
      space: String(given.space),
      ...said({
        name: textIn(given, "name"),
        colour: textIn(given, "colour"),
        icon: given["no-icon"] ? "" : textIn(given, "icon"),
        showDone: eitherOf(given, "show-done", "hide-done", "space set"),
      }),
    } satisfies SpaceServiceSetRequestJson;
    const next = nextFor("space set");
    const json = await act<SpaceServiceSetResponseJson>(on, "SpaceService/Set", asked, next);
    return { json, text: changeWords(changedSpace(json.space), json.action) };
  },
};

const move: Command = {
  name: "move",
  kind: "change",
  does: "Changes where a space is in your own order, and in nobody else's.",
  takes: taken,
  options: [
    { name: "before", value: "space", does: "The space it goes above, by its name or id." },
    { name: "after", value: "space", does: "The space it goes below, by its name or id." },
  ],
  examples: [
    {
      run: "foyer space move Presents --before Home",
      answer: `01a221a3-e981-74c7-8f13-a2d95b60e4c8  ▸ Presents · only you see it
01a221a3-e980-7b1e-9a52-6f0c3d8e1b70  ▸ Home · everyone sees it

Moved the space “Presents” before “Home”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer space move Home --after Presents --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Moved the space “Home” after “Presents”"
  },
  "spaces": [
    {
      "id": "01a221a3-e981-74c7-8f13-a2d95b60e4c8",
      "title": "Presents",
      "holdsMore": true,
      "space": {
        "kind": "SPACE_KIND_ORDINARY",
        "colour": "moss"
      }
    },
    {
      "id": "01a221a3-e980-7b1e-9a52-6f0c3d8e1b70",
      "title": "Home",
      "shared": true,
      "holdsMore": true,
      "space": {
        "kind": "SPACE_KIND_ORDINARY",
        "colour": "moss"
      }
    }
  ]
}`,
    },
  ],
  refusals: [
    noSpace,
    {
      when: "One of the two is the Inbox or the Budget",
      whatToDo: "Leave it. Each has a place of its own.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["space list", "space set"],
  async run(given, on) {
    refuseBoth(given, "before", "after", "space move");
    const [before, after] = [textIn(given, "before"), textIn(given, "after")];
    if (before === undefined && after === undefined) {
      throw mistyped("Say where it goes with --before or --after.", "space move");
    }
    const asked = {
      space: String(given.space),
      ...said({ before, after }),
    } satisfies SpaceServiceMoveRequestJson;
    const next = nextFor("space move");
    const json = await act<SpaceServiceMoveResponseJson>(on, "SpaceService/Move", asked, next);
    return { json, text: changeWords((json.spaces ?? []).map(spaceWords).join("\n"), json.action) };
  },
};

const share: Command = {
  name: "share",
  kind: "change",
  does: "Asks to share a space with everyone in the household, for good, which you then confirm in Foyer.",
  takes: taken,
  options: [],
  examples: [
    {
      run: "foyer space share Presents",
      answer: `Nobody else sees “Presents” yet. Its owner can share it here, and once shared, it stays shared:
https://foyer.example/01a221a3-e981-74c7-8f13-a2d95b60e4c8?share`,
    },
    {
      run: "foyer space share Presents --json",
      answer: `{
  "space": {
    "id": "01a221a3-e981-74c7-8f13-a2d95b60e4c8",
    "title": "Presents",
    "holdsMore": true,
    "space": {
      "kind": "SPACE_KIND_ORDINARY",
      "colour": "moss"
    }
  },
  "address": "https://foyer.example/01a221a3-e981-74c7-8f13-a2d95b60e4c8?share"
}`,
    },
  ],
  refusals: [
    noSpace,
    {
      when: "Everyone sees it already, or it's archived, or it's your Inbox",
      whatToDo: "Leave it. To share something in your Inbox, move it to a shared space.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["space list", "item move"],
  async run({ space }, on) {
    const asked = { space: String(space) } satisfies RequestShareRequestJson;
    const next = nextFor("space share");
    const json = await call<RequestShareResponseJson>(on, "SpaceService/RequestShare", asked, next);
    const { title } = json.space ?? {};
    return {
      json,
      text: `Nobody else sees “${title}” yet. Its owner can share it here, and once shared, it stays shared:\n${json.address}`,
    };
  },
};

const archive: Command = {
  name: "archive",
  kind: "change",
  does: "Puts a space away with everything in it, which can still be read but not changed.",
  takes: {
    ...taken,
    does: `${taken.does} What's coming up in it leaves Google Calendar, and guests, places and reminders added there won't come back.`,
  },
  options: [],
  examples: [
    {
      run: "foyer space archive Home",
      answer: `01a221a3-e980-7b1e-9a52-6f0c3d8e1b70  ▸ Home · everyone sees it · archived · moss

What's coming up in it left Google Calendar. Restoring the space puts it back there, but not the guests, places and reminders added there.

Archived the space “Home”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer space archive Presents",
      answer: `01a221a3-e981-74c7-8f13-a2d95b60e4c8  ▸ Presents · only you see it · archived · moss

Archived the space “Presents”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
  ],
  refusals: [
    noSpace,
    {
      when: "It's the Inbox or the Budget",
      whatToDo: "Leave it. The two are always there.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["space restore", "space list"],
  async run({ space }, on) {
    const asked = { space: String(space) } satisfies ArchiveRequestJson;
    const next = nextFor("space archive");
    const json = await act<ArchiveResponseJson>(on, "SpaceService/Archive", asked, next);
    const lost =
      json.leftGoogle &&
      "What's coming up in it left Google Calendar. Restoring the space puts it back there, but not the guests, places and reminders added there.";
    return {
      json,
      text: changeWords(sections(changedSpace(json.space), lost), json.action),
    };
  },
};

const restore: Command = {
  name: "restore",
  kind: "change",
  does: "Brings back a space that was archived, for whoever saw it before.",
  takes: { ...taken, does: "The space's name or id, as foyer space list --archived gives them." },
  options: [],
  examples: [
    {
      run: "foyer space restore Old flat",
      answer: `01a221a3-e982-70f3-b6e8-19c47d2a5f06  ▸ Old flat · everyone sees it · moss

Restored the space “Old flat”. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer space restore 01a221a3-e982-70f3-b6e8-19c47d2a5f06 --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Restored the space “Old flat”"
  },
  "space": {
    "id": "01a221a3-e982-70f3-b6e8-19c47d2a5f06",
    "title": "Old flat",
    "shared": true,
    "space": {
      "kind": "SPACE_KIND_ORDINARY",
      "colour": "moss"
    }
  }
}`,
    },
  ],
  refusals: [noSpace, notConnected, shareUsedUp],
  related: ["space archive", "space list"],
  async run({ space }, on) {
    const asked = { space: String(space) } satisfies RestoreRequestJson;
    const next = { ...nextFor("space restore"), not_found: "foyer space list --archived" };
    const json = await act<RestoreResponseJson>(on, "SpaceService/Restore", asked, next);
    return { json, text: changeWords(changedSpace(json.space), json.action, json.space ?? {}) };
  },
};

/** The commands that make and change spaces. */
export const spaceChanges: readonly Command[] = [add, set, move, share, archive, restore];

/** A space with its id beside it, and who sees it. */
export function spaceWords({ id, title, shared, archived }: ItemJson): string {
  const seenBy = shared ? "everyone sees it" : "only you see it";
  return besideId(id, detailed(`▸ ${title}`, seenBy, archived && "archived"));
}

function changedSpace(space: ItemJson = {}): string {
  const { colour, hidesDone } = space.space ?? {};
  return detailed(
    spaceWords(space),
    colour,
    space.icon && `icon ${space.icon}`,
    hidesDone && "leaves out its done tasks",
  );
}

function nextFor(path: string): Next {
  const help = `foyer ${path} --help`;
  return { not_found: "foyer space list", failed_precondition: help, invalid_argument: help };
}
