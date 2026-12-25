import type {
  GetPaintResponseJson,
  PaintJson,
  SetPaintRequestJson,
  SetPaintResponseJson,
  ShufflePaintResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/household_pb";
import { call } from "./api.ts";
import { act, changeWords } from "./changing.ts";
import type { Command, Given } from "./command.ts";
import { mistyped } from "./options.ts";
import { notConnected, shareUsedUp } from "./refusals.ts";

const parts = {
  strength: "how strong the colours are",
  edges: "how far they bleed",
  colours: "how many it mixes, from one",
  variety: "how much one thing's paint differs from another's",
  grain: "how much of it settles in the paper",
  rims: "how dark its edges dry",
  blooms: "how often water pushes it back into a pale patch",
} as const;

type Part = keyof typeof parts;

const names = Object.keys(parts) as Part[];

const paintShow: Command = {
  name: "paint show",
  kind: "look",
  does: "Shows how everyone's watercolours are mixed.",
  options: [],
  examples: [
    {
      run: "foyer household paint show",
      answer: `Strength  35%, how strong the colours are
Edges     40%, how far they bleed
Colours   40%, how many it mixes, from one
Variety   100%, how much one thing's paint differs from another's
Grain     50%, how much of it settles in the paper
Rims      50%, how dark its edges dry
Blooms    50%, how often water pushes it back into a pale patch
Shuffle   0, which way everything is painted`,
    },
    {
      run: "foyer household paint show --json",
      answer: `{
  "paint": {
    "strength": 0.35,
    "edges": 0.4,
    "colours": 0.4,
    "variety": 1,
    "grain": 0.5,
    "rims": 0.5,
    "blooms": 0.5
  }
}`,
    },
  ],
  refusals: [notConnected, shareUsedUp],
  related: ["household paint set", "household paint shuffle"],
  async run(_, on) {
    const json = await call<GetPaintResponseJson>(on, "HouseholdService/GetPaint", {});
    return { json, text: paintWords(json.paint) };
  },
};

const paintSet: Command = {
  name: "paint set",
  kind: "change",
  does: "Changes how everyone's watercolours are mixed, and leaves the rest of the mix as it is.",
  options: names.map((name) => ({
    name,
    value: "percent",
    does: `${parts[name].charAt(0).toUpperCase()}${parts[name].slice(1)}: a whole number from 0 to 100.`,
  })),
  examples: [
    {
      run: "foyer household paint set --strength 60 --grain 80",
      answer: `Strength  60%, how strong the colours are
Edges     40%, how far they bleed
Colours   40%, how many it mixes, from one
Variety   100%, how much one thing's paint differs from another's
Grain     80%, how much of it settles in the paper
Rims      50%, how dark its edges dry
Blooms    50%, how often water pushes it back into a pale patch
Shuffle   0, which way everything is painted

Changed the paint.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer household paint set --edges 20 --colours 100 --variety 30 --rims 0 --blooms 10 --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Changed the paint"
  },
  "paint": {
    "strength": 0.35,
    "edges": 0.2,
    "colours": 1,
    "variety": 0.3,
    "grain": 0.5,
    "blooms": 0.1
  }
}`,
    },
  ],
  refusals: [
    {
      when: "Nothing is given to change, or a number isn't a whole one from 0 to 100",
      whatToDo: "See the mix it has now with foyer household paint show.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["household paint show", "household paint shuffle", "history undo"],
  async run(given, on) {
    const asked = mixIn(given) satisfies SetPaintRequestJson;
    const json = await act<SetPaintResponseJson>(on, "HouseholdService/SetPaint", asked, {
      invalid_argument: "foyer household paint set --help",
    });
    return { json, text: changeWords(paintWords(json.paint), json.action) };
  },
};

const paintShuffle: Command = {
  name: "paint shuffle",
  kind: "change",
  does: "Paints everything another way for everyone, with the same mix.",
  options: [],
  examples: [
    {
      run: "foyer household paint shuffle",
      answer: `Strength  35%, how strong the colours are
Edges     40%, how far they bleed
Colours   40%, how many it mixes, from one
Variety   100%, how much one thing's paint differs from another's
Grain     50%, how much of it settles in the paper
Rims      50%, how dark its edges dry
Blooms    50%, how often water pushes it back into a pale patch
Shuffle   1, which way everything is painted

Shuffled the paint.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer household paint shuffle --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Shuffled the paint"
  },
  "paint": {
    "strength": 0.35,
    "edges": 0.4,
    "colours": 0.4,
    "variety": 1,
    "shuffle": 1,
    "grain": 0.5,
    "rims": 0.5,
    "blooms": 0.5
  }
}`,
    },
  ],
  refusals: [notConnected, shareUsedUp],
  related: ["household paint show", "household paint set", "history undo"],
  async run(_, on) {
    const json = await act<ShufflePaintResponseJson>(on, "HouseholdService/ShufflePaint", {});
    return { json, text: changeWords(paintWords(json.paint), json.action) };
  },
};

/** The commands about the household's watercolours. */
export const paintCommands: readonly Command[] = [paintShow, paintSet, paintShuffle];

function mixIn(given: Given): { [Name in Part]?: number } {
  const set = names.filter((name) => given[name] !== undefined);
  if (set.length === 0) {
    throw mistyped(`Say what to change, such as --strength 60.`, "household paint set");
  }
  return Object.fromEntries(set.map((name) => [name, shareIn(name, String(given[name]))]));
}

function shareIn(name: Part, typed: string): number {
  const [, number] = /^(\d{1,3})\s?%?$/.exec(typed) ?? [];
  if (number !== undefined && Number(number) <= 100) return Number(number) / 100;
  throw mistyped(
    `--${name} is a whole number from 0 to 100, and "${typed}" isn't.`,
    "household paint set",
  );
}

function paintWords(paint: PaintJson = {}): string {
  const mixed = names.map((name) => {
    const title = `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
    return `${title.padEnd(8)}  ${Math.round(Number(paint[name] ?? 0) * 100)}%, ${parts[name]}`;
  });
  return [...mixed, `Shuffle   ${paint.shuffle ?? 0}, which way everything is painted`].join("\n");
}
