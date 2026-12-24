import type {
  SpaceServiceGetRequestJson,
  SpaceServiceGetResponseJson,
  SpaceServiceListRequestJson,
  SpaceServiceListResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/space_pb";
import { call } from "./api.ts";
import type { Command, Root } from "./command.ts";
import { besideId, detailed, documentWords } from "./describe-items.ts";
import { notConnected, shareUsedUp } from "./refusals.ts";

const list: Command = {
  name: "list",
  does: "Lists your spaces in the order of the app's menu, and who sees each.",
  options: [{ name: "archived", does: "Lists the archived ones instead." }],
  examples: [
    {
      run: "foyer space list",
      answer: `019ae0f4-6c03-70d8-a2f5-7be49c10d863  ▸ Inbox · only you see it
01a221a3-e980-7b1e-9a52-6f0c3d8e1b70  ▸ Home · everyone sees it
01a221a3-e981-74c7-8f13-a2d95b60e4c8  ▸ Presents · only you see it
019ae0f4-6bfe-7946-8c31-e60a5f27b9d4  ▸ Budget · everyone sees it`,
    },
    {
      run: "foyer space list --archived",
      answer: `01a221a3-e982-70f3-b6e8-19c47d2a5f06  ▸ Old flat · everyone sees it`,
    },
  ],
  refusals: [notConnected, shareUsedUp],
  related: ["space show", "budget show"],
  async run({ archived }, on) {
    const asked = { archived: archived === true } satisfies SpaceServiceListRequestJson;
    const json = await call<SpaceServiceListResponseJson>(on, "SpaceService/List", asked);
    const spaces = (json.spaces ?? []).map(({ id, title, shared }) =>
      besideId(id, detailed(`▸ ${title}`, shared ? "everyone sees it" : "only you see it")),
    );
    return { json, text: spaces.join("\n") || "No space is archived." };
  },
};

const show: Command = {
  name: "show",
  does: "Opens a space, with what's in it and what's coming up.",
  takes: {
    name: "space",
    does: "The space's name, whatever its capitals and accents, or its id. inbox is your own Inbox.",
    many: true,
  },
  options: [{ name: "done", does: "Also shows the done tasks that the space hides." }],
  examples: [
    {
      run: "foyer space show home",
      answer: `# Home
Id: 01a221a3-e980-7b1e-9a52-6f0c3d8e1b70
Seen by: everyone in the household

01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · Tue 2026-12-08 · repeats every Tuesday
01a221a3-e985-7a90-9e27-3b6df8c1504a  - [ ] Return the library books · Mon 2026-11-30 · late
01a221a3-e984-7639-8c5d-e07b14f6a93e  ▸ Birthday party · Sat 2026-12-05, 19:00–23:00 · holds more

Coming up
01a221a3-e986-7e4c-b07a-92f51d3e8c67  ▸ Dentist · Wed 2026-12-02, 16:30 · in Home
01a221a3-e987-7517-8d9f-c4a80b2e76f3  ▸ Skiing · Sat 2026-12-26 to Tue 2026-12-29 · in Home`,
    },
    {
      run: "foyer space show inbox --done",
      answer: `# Inbox
Id: 019ae0f4-6c03-70d8-a2f5-7be49c10d863
Seen by: only you

01a221a3-e98a-7385-8e6b-b5f27a91d0c4  - [ ] Buy milk`,
    },
  ],
  refusals: [
    {
      when: "No space has that name or id, or only someone else sees it",
      whatToDo: "See yours with foyer space list.",
    },
    { when: "It's the Budget", whatToDo: "Open it with foyer budget show." },
    notConnected,
    shareUsedUp,
  ],
  related: ["space list", "item show", "budget show"],
  async run({ space, done }, on) {
    const asked = {
      space: String(space),
      withDone: done === true,
    } satisfies SpaceServiceGetRequestJson;
    const json = await call<SpaceServiceGetResponseJson>(on, "SpaceService/Get", asked, {
      not_found: "foyer space list",
      failed_precondition: "foyer budget show",
    });
    return { json, text: documentWords(json.document ?? {}) };
  },
};

/** The places at the top that hold everything else. */
export const space: Root = {
  name: "space",
  does: "Lists and opens spaces, which hold everything else.",
  about: `Everything in Foyer is in a space. Each is shared with everyone in the household or seen only by whoever made it, and so is all that's in it.

Your Inbox, which only you see, is where what you capture lands. The Budget is a space too, and opens with foyer budget show. An archived space can still be read.`,
  commands: [list, show],
};
