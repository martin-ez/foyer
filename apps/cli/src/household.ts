import type {
  GetUsageResponseJson,
  HouseholdServiceGetResponseJson,
  LimitJson,
  LimitUseJson,
} from "@foyer/shared/gen/foyer/api/v1/household_pb";
import { call } from "./api.ts";
import type { Command, Root } from "./command.ts";
import { momentWords } from "./describe-dates.ts";
import { besideId, detailed } from "./describe-items.ts";
import { paintCommands } from "./paint.ts";
import { notConnected, shareUsedUp } from "./refusals.ts";

const show: Command = {
  name: "show",
  kind: "look",
  does: "Says who is in the household, and its currency.",
  options: [],
  examples: [
    {
      run: "foyer household show",
      answer: `019ae0f4-6c00-7a51-8d3e-2f9b61c07d44  Sam · you, whom this command acts for
019ae0f4-8a16-7e02-9b47-d15c3a80f6e9  Alex
Its currency is EUR.`,
    },
    {
      run: "foyer household show --json",
      answer: `{
  "members": [
    {
      "id": "019ae0f4-6c00-7a51-8d3e-2f9b61c07d44",
      "name": "Sam"
    },
    {
      "id": "019ae0f4-8a16-7e02-9b47-d15c3a80f6e9",
      "name": "Alex"
    }
  ],
  "actsFor": "019ae0f4-6c00-7a51-8d3e-2f9b61c07d44",
  "currency": "EUR"
}`,
    },
  ],
  refusals: [notConnected, shareUsedUp],
  related: ["auth status", "space list"],
  async run(_, on) {
    const json = await call<HouseholdServiceGetResponseJson>(on, "HouseholdService/Get", {});
    const { members = [], actsFor, currency } = json;
    return {
      json,
      text: [
        ...members.map(({ id, name = "" }) =>
          besideId(id, detailed(name, id === actsFor && "you, whom this command acts for")),
        ),
        ...(members.length === 1 ? ["Nobody else has joined the household yet."] : []),
        currency ? `Its currency is ${currency}.` : "It has no currency yet.",
      ].join("\n"),
    };
  },
};

const usage: Command = {
  name: "usage",
  kind: "look",
  does: "Says how much is used of the free plan that Foyer runs on.",
  options: [],
  examples: [
    {
      run: "foyer household usage",
      answer: `Requests today            31%, 31,200 of 100,000
Live updates today        0%, 0 of 33,333
Saves today               9%, 9,400 of 100,000
Reads today               13%, 640,000 of 5,000,000
Programs' share of today  0%
Words in pictures today   0%, 0 of 200 pictures
Search                    12%, 1,240 of 10,000 in the last 24 hours
Storage                   13%, 650 MB of 5,000 MB
Pictures                  under 1%, 0.5 MB of 1,500 MB

What's counted by day starts again on Thu 2026-12-03, 00:00 UTC.`,
    },
    {
      run: "foyer household usage --json",
      answer: `{
  "limits": [
    {
      "limit": "LIMIT_REQUESTS",
      "used": "31200",
      "most": "100000"
    },
    {
      "limit": "LIMIT_LIVE_UPDATES",
      "most": "33333"
    },
    {
      "limit": "LIMIT_SAVES",
      "used": "9400",
      "most": "100000"
    },
    {
      "limit": "LIMIT_READS",
      "used": "640000",
      "most": "5000000"
    },
    {
      "limit": "LIMIT_CONNECTIONS",
      "most": "5000"
    },
    {
      "limit": "LIMIT_PICTURES_READ",
      "most": "200"
    },
    {
      "limit": "LIMIT_SEARCH_BY_MEANING",
      "used": "1240",
      "most": "10000"
    },
    {
      "limit": "LIMIT_STORAGE",
      "used": "650000000",
      "most": "5000000000"
    },
    {
      "limit": "LIMIT_PICTURES",
      "used": "480064",
      "most": "1500000000"
    }
  ],
  "startsAgainAt": "2026-12-03T00:00:00Z"
}`,
    },
  ],
  refusals: [notConnected, shareUsedUp],
  related: ["household show", "auth status"],
  async run(_, on) {
    const json = await call<GetUsageResponseJson>(on, "HouseholdService/GetUsage", {});
    const { limits = [], startsAgainAt = "" } = json;
    const longest = Math.max(...Object.values(limitNames).map((name) => name.length));
    const known = limits.map((use) => {
      const name = limitNames[use.limit ?? "LIMIT_UNSPECIFIED"] ?? use.limit ?? "";
      return `${name.padEnd(longest)}  ${useWords(use)}`;
    });
    return {
      json,
      text: `${known.join("\n")}\n\nWhat's counted by day starts again on ${momentWords(startsAgainAt)}.`,
    };
  },
};

/** What everyone in the household shares. */
export const household: Root = {
  name: "household",
  does: "Says who is in the household, and what everyone shares.",
  about: `Everyone in the household sees the same shared spaces, Budget and paint. What's private to one of them isn't anywhere in the answers to another. Changing the paint changes how Foyer looks for everyone, so do it only when you're asked to.

Foyer runs on a free plan. When a day's limit is used up, everyone's Foyer stops saving or loading until the next day, so the programs connected to it have a small share of each day: foyer help limits.`,
  commands: [show, usage, ...paintCommands],
};

const limitNames: Record<LimitJson, string> = {
  LIMIT_UNSPECIFIED: "",
  LIMIT_REQUESTS: "Requests today",
  LIMIT_LIVE_UPDATES: "Live updates today",
  LIMIT_SAVES: "Saves today",
  LIMIT_READS: "Reads today",
  LIMIT_CONNECTIONS: "Programs' share of today",
  LIMIT_PICTURES_READ: "Words in pictures today",
  LIMIT_SEARCH_BY_MEANING: "Search",
  LIMIT_STORAGE: "Storage",
  LIMIT_PICTURES: "Pictures",
};

function useWords({ limit, used = "0", most = "0" }: LimitUseJson): string {
  const share = Number(most) === 0 ? 0 : (Number(used) / Number(most)) * 100;
  const percent = share > 0 && share < 1 ? "under 1%" : `${Math.round(share)}%`;
  if (limit === "LIMIT_CONNECTIONS") return percent;
  const inBytes = limit === "LIMIT_STORAGE" || limit === "LIMIT_PICTURES";
  const amount = (count: string | number) =>
    inBytes
      ? `${(Number(count) / 1_000_000).toLocaleString("en", { maximumFractionDigits: 1 })} MB`
      : Number(count).toLocaleString("en");
  const what = (limit && whatIsCounted[limit]) ?? "";
  return `${percent}, ${amount(used)} of ${amount(most)}${what}`;
}

const whatIsCounted: { [Which in LimitJson]?: string } = {
  LIMIT_PICTURES_READ: " pictures",
  LIMIT_SEARCH_BY_MEANING: " in the last 24 hours",
};
