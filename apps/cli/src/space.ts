import type {
  SpaceServiceGetRequestJson,
  SpaceServiceGetResponseJson,
  SpaceServiceListRequestJson,
  SpaceServiceListResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/space_pb";
import { call } from "./api.ts";
import type { Command, Root } from "./command.ts";
import { documentWords } from "./describe-items.ts";
import { noSpace, notConnected, shareUsedUp } from "./refusals.ts";
import { spaceChanges, spaceWords } from "./space-changes.ts";

const list: Command = {
  name: "list",
  kind: "look",
  does: "Lists your spaces in the order of the app's menu, with who sees each and its colour.",
  options: [{ name: "archived", does: "Lists the archived ones instead." }],
  examples: [
    {
      run: "foyer space list",
      answer: `019ae0f4-6c03-70d8-a2f5-7be49c10d863  ▸ Inbox · only you see it
01a221a3-e980-7b1e-9a52-6f0c3d8e1b70  ▸ Home · everyone sees it · moss
01a221a3-e981-74c7-8f13-a2d95b60e4c8  ▸ Presents · only you see it · moss
019ae0f4-6bfe-7946-8c31-e60a5f27b9d4  ▸ Budget · everyone sees it · ochre`,
    },
    {
      run: "foyer space list --archived",
      answer: `01a221a3-e982-70f3-b6e8-19c47d2a5f06  ▸ Old flat · everyone sees it · moss`,
    },
  ],
  refusals: [notConnected, shareUsedUp],
  related: ["space show", "space add", "budget show"],
  async run({ archived }, on) {
    const asked = { archived: archived === true } satisfies SpaceServiceListRequestJson;
    const json = await call<SpaceServiceListResponseJson>(on, "SpaceService/List", asked);
    const listed = (json.spaces ?? []).map((each) => spaceWords({ ...each, archived: false }));
    return { json, text: listed.join("\n") || "No space is archived." };
  },
};

const show: Command = {
  name: "show",
  kind: "look",
  does: "Opens a space, with what's in it and what's next there within a week.",
  takes: {
    name: "space",
    does: "The space's name, whatever its capitals, accents and quotes, or its id. inbox is your own Inbox.",
    many: true,
  },
  options: [{ name: "done", does: "Also shows the done tasks that the space hides." }],
  examples: [
    {
      run: "foyer space show home",
      answer: `# Home
Id: 01a221a3-e980-7b1e-9a52-6f0c3d8e1b70
Seen by: everyone in the household
Colour: moss

01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · Tue 2026-12-08 · repeats every Tuesday
01a221a3-e985-7a90-9e27-3b6df8c1504a  - [ ] Return the library books · Mon 2026-11-30 · late
01a221a3-e984-7639-8c5d-e07b14f6a93e  ▸ Birthday party · Sat 2026-12-05, 19:00–23:00 · holds more
01a221a3-e986-7e4c-b07a-92f51d3e8c67  ▸ Dentist · Wed 2026-12-02, 16:30
01a221a3-e987-7517-8d9f-c4a80b2e76f3  ▸ Skiing · Sat 2026-12-26 to Tue 2026-12-29

Coming up
01a221a3-e986-7e4c-b07a-92f51d3e8c67  ▸ Dentist · Wed 2026-12-02, 16:30`,
    },
    {
      run: "foyer space show inbox --done",
      answer: `# Inbox
Id: 019ae0f4-6c03-70d8-a2f5-7be49c10d863
Seen by: only you
Done tasks: left out some time after they're done

01a221a3-e98a-7385-8e6b-b5f27a91d0c4  - [ ] Buy milk
01a221a3-e98f-7c16-a3f0-4d82e97b5c61  - [x] Post the parcel · done by Sam`,
    },
  ],
  refusals: [
    noSpace,
    { when: "It's the Budget", whatToDo: "Open it with foyer budget show." },
    notConnected,
    shareUsedUp,
  ],
  related: ["space list", "space set", "item show", "budget show"],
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
  does: "Opens, makes and changes spaces, which hold everything else.",
  about: `Everything in Foyer is in a space. Each is shared with everyone in the household or seen only by whoever made it, and so is all that's in it. A new one is yours alone. foyer help sharing says how to share it, and what can't be taken back.

Your Inbox, which only you see, is where what you capture lands. The Budget is a space too, and opens with foyer budget show. Both are always there, so neither can be renamed, given another colour, moved, shared or archived. The Inbox always hides its done tasks, which foyer space show inbox --done shows.

A space that nobody needs any more is archived, not deleted. It can still be read, but nothing in it changes until it's restored. Meanwhile what was coming up in it leaves Google Calendar, and what people added there, such as guests and places, doesn't come back with it.`,
  commands: [list, show, ...spaceChanges],
};
