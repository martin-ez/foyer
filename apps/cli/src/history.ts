import type { ActionJson } from "@foyer/shared/gen/foyer/api/v1/action_pb";
import type {
  HistoryServiceListRequestJson,
  HistoryServiceListResponseJson,
  UndoRequestJson,
  UndoResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/history_pb";
import { call } from "./api.ts";
import { untilAnswered } from "./changing.ts";
import type { Command, Root } from "./command.ts";
import { momentWords } from "./describe-dates.ts";
import { besideId, detailed, sections } from "./describe-items.ts";
import { Failure } from "./failure.ts";
import { limitIn } from "./options.ts";
import { notConnected, shareUsedUp } from "./refusals.ts";
import type { Surroundings } from "./surroundings.ts";

const mostActions = 500;

const list: Command = {
  name: "list",
  kind: "look",
  does: "Lists what this connection did in the last 30 days, newest first.",
  options: [
    { name: "limit", value: "number", does: "The most to list, up to 500. It's 50 if left out." },
  ],
  examples: [
    {
      run: "foyer history list",
      answer: `01a221a5-d7b3-7a29-94e6-c05f7b1d38a2  Wed 2026-12-02, 09:33 UTC · Ticked “Buy milk”
01a221a4-ed53-7f60-b2c7-3e81a5d9046b  Wed 2026-12-02, 09:32 UTC · Moved “Order the cake” to Friday
01a221a4-02f3-7c1e-8a5b-d94e60b7f218  Wed 2026-12-02, 09:31 UTC · Added 3 lines to Birthday party`,
    },
    {
      run: "foyer history list --limit 1 --json",
      answer: `{
  "actions": [
    {
      "id": "01a221a5-d7b3-7a29-94e6-c05f7b1d38a2",
      "at": "2026-12-02T09:33:00Z",
      "what": "Ticked “Buy milk”"
    }
  ],
  "more": true
}`,
    },
  ],
  refusals: [
    { when: "The limit isn't from 1 to 500", whatToDo: "Run it again with another limit." },
    notConnected,
    shareUsedUp,
  ],
  related: ["history undo"],
  async run(given, on) {
    const json = await listed(on, limitIn(given, mostActions, "history list"));
    const { actions = [], more } = json;
    return {
      json,
      text: sections(
        actions.map(actionWords).join("\n") || "This connection did nothing in the last 30 days.",
        more && "There's more. Ask for it with a higher --limit, up to 500.",
      ),
    };
  },
};

const undo: Command = {
  name: "undo",
  kind: "change",
  does: "Takes back one thing this connection did, and nothing done since.",
  takes: {
    name: "action",
    does: "The action's id, as foyer history list gives it. It's the last one that isn't undone if left out.",
    optional: true,
  },
  options: [],
  examples: [
    { run: "foyer history undo", answer: `Undone: Ticked “Buy milk”.` },
    {
      run: "foyer history undo 01a221a4-02f3-7c1e-8a5b-d94e60b7f218",
      answer: `Undone: Added 3 lines to Birthday party.`,
    },
  ],
  refusals: [
    {
      when: "This connection did nothing with that id in the last 30 days, or nothing at all",
      whatToDo: "List what it did with foyer history list. It can't undo what others did.",
    },
    {
      when: "Someone changed the same thing since, or is writing there now",
      whatToDo: "Leave it as they made it, or change it with a command of its own.",
    },
    {
      when: "A later action changed the same thing",
      whatToDo: "Undo that one first. The refusal gives its id.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["history list"],
  async run({ action }, on) {
    const asked = {
      actionId: typeof action === "string" ? action : await lastAction(on),
    } satisfies UndoRequestJson;
    const next = {
      not_found: "foyer history list",
      failed_precondition: "foyer help undo",
      invalid_argument: "foyer history list",
    };
    const json = await untilAnswered(on, () =>
      call<UndoResponseJson>(on, "HistoryService/Undo", asked, next),
    );
    return { json, text: `Undone: ${json.action?.what}.` };
  },
};

/** What the connection did, and how to take it back. */
export const history: Root = {
  name: "history",
  does: "Lists what this connection did, and takes it back.",
  about: `Everything a command changes is kept for 30 days as one action, however many things it changed, so that it can be taken back. Only you see the list, here and in Foyer's Settings under Connected apps.

It holds what this connection did, and not what anyone did in the app or with another connection. Connecting Google Calendar and choosing which of its calendars show aren't in it. foyer help undo says when something can't be taken back.`,
  commands: [list, undo],
};

function listed(on: Surroundings, limit: number): Promise<HistoryServiceListResponseJson> {
  const asked = { limit } satisfies HistoryServiceListRequestJson;
  return call(on, "HistoryService/List", asked, { invalid_argument: "foyer history list --help" });
}

async function lastAction(on: Surroundings): Promise<string> {
  const { actions = [], more } = await listed(on, 0);
  const last = actions.find(({ undone }) => !undone);
  if (last?.id) return last.id;
  throw new Failure(
    "refused",
    more
      ? `The last ${actions.length} actions are undone already. Name an earlier one.`
      : "There's nothing to undo: this connection did nothing in the last 30 days that isn't undone.",
    more ? "foyer history list --limit 500" : "foyer history list",
  );
}

function actionWords({ id, at, what, undone }: ActionJson): string {
  return besideId(id, detailed(at && momentWords(at), what, undone && "undone"));
}
