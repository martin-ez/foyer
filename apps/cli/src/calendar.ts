import type {
  CalendarEntryJson,
  CalendarRangeJson,
  GetGoogleResponseJson,
  GetRangeRequestJson,
  GetRangeResponseJson,
  GetTodayResponseJson,
  GoogleEventJson,
  GoogleStateJson,
  ListOthersResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/calendar_pb";
import type { ItemJson, WhenJson } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { call } from "./api.ts";
import type { Command, Example, Root } from "./command.ts";
import { dayWords, hoursWords, whenWords } from "./describe-dates.ts";
import {
  besideId,
  detailed,
  itemElsewhere,
  itemMark,
  noName,
  placeOf,
  sections,
  stateOf,
  titled,
} from "./describe-items.ts";
import { notConnected, shareUsedUp } from "./refusals.ts";

const today: Command = {
  name: "today",
  does: "Says what's on today as the app does, late tasks first.",
  options: [],
  examples: [
    {
      run: "foyer calendar today",
      answer: `Today is Wed 2026-12-02.

Late
01a221a3-e985-7a90-9e27-3b6df8c1504a  - [ ] Return the library books · Mon 2026-11-30 · late · in Home

Today
01a221a3-e986-7e4c-b07a-92f51d3e8c67  16:30 ▸ Dentist · in Home
Google: Work                          11:00–12:00 ▸ Review`,
    },
    {
      run: "foyer calendar today --json",
      answer: `{
  "today": "2026-12-02",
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
    },
    {
      "id": "01a221a3-e986-7e4c-b07a-92f51d3e8c67",
      "title": "Dentist",
      "in": [
        {
          "id": "01a221a3-e980-7b1e-9a52-6f0c3d8e1b70",
          "title": "Home"
        }
      ],
      "shared": true,
      "when": {
        "starts": "2026-12-02T16:30"
      }
    }
  ],
  "events": [
    {
      "title": "Review",
      "calendar": "Work",
      "when": {
        "starts": "2026-12-02T11:00",
        "ends": "2026-12-02T12:00",
        "timeZone": "UTC"
      }
    }
  ]
}`,
    },
  ],
  refusals: [notConnected, shareUsedUp],
  related: ["calendar day", "calendar week"],
  async run(_, on) {
    const json = await call<GetTodayResponseJson>(on, "CalendarService/GetToday", {});
    const { today: day = "", items = [], events = [] } = json;
    const late = items.filter((item) => item.late);
    const others = items.filter((item) => !item.late);
    const now = [...others.map((item) => itemOn(day, item)), ...events.map((e) => eventOn(day, e))];
    return {
      json,
      text: sections(
        `Today is ${dayWords(day)}.`,
        late.length > 0 && titled("Late", late.map(itemElsewhere)),
        now.length > 0 ? titled("Today", now) : "Nothing is on today.",
      ),
    };
  },
};

const day = calendarCommand({
  name: "day",
  does: "Says what's on a day.",
  range: "CALENDAR_RANGE_DAY",
  date: "The day, as in 2026-12-22. It's today if left out.",
  examples: [
    {
      run: "foyer calendar day --date 2026-12-05",
      answer: `Sat 2026-12-05. Today is Wed 2026-12-02.

01a221a3-e984-7639-8c5d-e07b14f6a93e  19:00–23:00 ▸ Birthday party · holds more · in Home
01a221a3-e98c-714e-8b72-f9a36c5d01e8  - [ ] Rent · 980 every month · holds more · in Budget`,
    },
    {
      run: "foyer calendar day",
      answer: `Wed 2026-12-02, today.

Google: Work                          11:00–12:00 ▸ Review
01a221a3-e986-7e4c-b07a-92f51d3e8c67  16:30 ▸ Dentist · in Home`,
    },
  ],
});

const week = calendarCommand({
  name: "week",
  does: "Says what's on in a week, from Monday to Sunday.",
  range: "CALENDAR_RANGE_WEEK",
  date: "Any day in it, as in 2026-12-22. It's this week if left out.",
  examples: [
    {
      run: "foyer calendar week",
      answer: `Mon 2026-11-30 to Sun 2026-12-06. Today is Wed 2026-12-02.

Mon 2026-11-30
01a221a3-e985-7a90-9e27-3b6df8c1504a  - [ ] Return the library books · late · in Home

Wed 2026-12-02
Google: Work                          11:00–12:00 ▸ Review
01a221a3-e986-7e4c-b07a-92f51d3e8c67  16:30 ▸ Dentist · in Home

Thu 2026-12-03
01a221a3-e988-72bd-a6c3-7f19e5d04b8a  - [ ] Order the cake · in Home › Birthday party

Sat 2026-12-05
01a221a3-e984-7639-8c5d-e07b14f6a93e  19:00–23:00 ▸ Birthday party · holds more · in Home
01a221a3-e98c-714e-8b72-f9a36c5d01e8  - [ ] Rent · 980 every month · holds more · in Budget

Nothing is on the other days.`,
    },
    {
      run: "foyer calendar week --date 2026-12-24",
      answer: `Mon 2026-12-21 to Sun 2026-12-27. Today is Wed 2026-12-02.

Lasting several days
01a221a3-e987-7517-8d9f-c4a80b2e76f3  ▸ Skiing · Sat 2026-12-26 to Tue 2026-12-29 · in Home

Tue 2026-12-22
01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · repeats every Tuesday · in Home

Nothing is on the other days.`,
    },
  ],
});

const month = calendarCommand({
  name: "month",
  does: "Says what's on in a month.",
  range: "CALENDAR_RANGE_MONTH",
  date: "The month, as in 2026-12, or any day in it. It's this month if left out.",
  examples: [
    {
      run: "foyer calendar month --date 2027-01",
      answer: `Fri 2027-01-01 to Sun 2027-01-31. Today is Wed 2026-12-02.

Tue 2027-01-05
01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · repeats every Tuesday · in Home
01a221a3-e98c-714e-8b72-f9a36c5d01e8  - [ ] Rent · 980 every month · holds more · in Budget

Tue 2027-01-12
01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · repeats every Tuesday · in Home

Tue 2027-01-19
01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · repeats every Tuesday · in Home

Tue 2027-01-26
01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · repeats every Tuesday · in Home

Nothing is on the other days.

Your other Google calendars aren't here, since Settings leaves them out of the month. foyer calendar week has them.`,
    },
    {
      run: "foyer calendar month",
      answer: `Tue 2026-12-01 to Thu 2026-12-31. Today is Wed 2026-12-02.

Lasting several days
01a221a3-e987-7517-8d9f-c4a80b2e76f3  ▸ Skiing · Sat 2026-12-26 to Tue 2026-12-29 · in Home

Wed 2026-12-02
01a221a3-e986-7e4c-b07a-92f51d3e8c67  16:30 ▸ Dentist · in Home

Thu 2026-12-03
01a221a3-e988-72bd-a6c3-7f19e5d04b8a  - [ ] Order the cake · in Home › Birthday party

Sat 2026-12-05
01a221a3-e984-7639-8c5d-e07b14f6a93e  19:00–23:00 ▸ Birthday party · holds more · in Home
01a221a3-e98c-714e-8b72-f9a36c5d01e8  - [ ] Rent · 980 every month · holds more · in Budget

Tue 2026-12-08
01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · repeats every Tuesday · in Home

Tue 2026-12-15
01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · repeats every Tuesday · in Home

Tue 2026-12-22
01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · repeats every Tuesday · in Home

Tue 2026-12-29
01a221a3-e983-7d28-a4b1-58e37c0f9d12  - [ ] Take the bins out · repeats every Tuesday · in Home

Nothing is on the other days.

Your other Google calendars aren't here, since Settings leaves them out of the month. foyer calendar week has them.`,
    },
  ],
});

const googleStatus: Command = {
  name: "google status",
  does: "Says whether your Google Calendar is connected, and what Foyer shows of it.",
  options: [],
  examples: [
    {
      run: "foyer calendar google status",
      answer: `Google Calendar is connected, and has what's on Foyer's calendar.
Foyer also shows Work, but not in the month.`,
    },
    {
      run: "foyer calendar google status --json",
      answer: `{
  "state": "GOOGLE_STATE_CONNECTED",
  "showing": [
    "Work"
  ]
}`,
    },
  ],
  refusals: [notConnected, shareUsedUp],
  related: ["calendar google list", "calendar week"],
  async run(_, on) {
    const json = await call<GetGoogleResponseJson>(on, "CalendarService/GetGoogle", {});
    const { state = "GOOGLE_STATE_UNSPECIFIED", showing = [], othersInMonth } = json;
    const others =
      showing.length === 0
        ? "Your other Google calendars don't show in Foyer."
        : `Foyer also shows ${showing.join(", ")}, ${othersInMonth ? "in the month too" : "but not in the month"}.`;
    const isOn = !["GOOGLE_STATE_OFF", "GOOGLE_STATE_UNAVAILABLE"].includes(state);
    return { json, text: [googleStates[state] ?? state, ...(isOn ? [others] : [])].join("\n") };
  },
};

const googleList: Command = {
  name: "google list",
  does: "Lists the other calendars in your Google account, and which ones Foyer shows.",
  options: [],
  examples: [
    {
      run: "foyer calendar google list",
      answer: `- [x] Work · shows in Foyer
- [ ] Football · doesn't show · says only when you're busy`,
    },
    {
      run: "foyer calendar google list --json",
      answer: `{
  "calendars": [
    {
      "id": "c_188f0c4d7b2e95a6@group.calendar.google.com",
      "name": "Work",
      "shown": true
    },
    {
      "id": "c_5a93e61b0d7c42f8@group.calendar.google.com",
      "name": "Football",
      "busyOnly": true
    }
  ]
}`,
    },
  ],
  refusals: [
    {
      when: "Google Calendar isn't connected, or you didn't let Foyer see your other calendars",
      whatToDo: "Someone has to let it in Foyer's Settings, under Google Calendar.",
    },
    { when: "Google doesn't answer", whatToDo: "Try again in a moment." },
    notConnected,
    shareUsedUp,
  ],
  related: ["calendar google status"],
  async run(_, on) {
    const json = await call<ListOthersResponseJson>(
      on,
      "CalendarService/ListOthers",
      {},
      {
        failed_precondition: "foyer calendar google status",
      },
    );
    const calendars = (json.calendars ?? []).map(({ name = "", shown, busyOnly }) =>
      detailed(
        `- [${shown ? "x" : " "}] ${name}`,
        shown ? "shows in Foyer" : "doesn't show",
        busyOnly && "says only when you're busy",
      ),
    );
    return { json, text: calendars.join("\n") || "Your Google account has no other calendars." };
  },
};

/** What is when. */
export const calendar: Root = {
  name: "calendar",
  does: "Says what's on today, or on any day, week or month.",
  about: `The calendar has the tasks, events and pages with a date that you see in Foyer, whichever space they're in, and the other Google calendars you chose to show.

Of the Budget, it only has the bills that someone pays by hand, which are tasks. Those paid by themselves are in foyer budget due too, by date, and with --kind income, so is what comes in.

A late task is in foyer calendar today, and on the day it was for. What's ticked today stays in foyer calendar today until the day ends, whichever day it was for.

Days are those of the time zone in foyer auth status. foyer help dates says how to write them.`,
  commands: [today, day, week, month, googleStatus, googleList],
};

function calendarCommand(about: {
  name: string;
  does: string;
  range: CalendarRangeJson;
  date: string;
  examples: [Example, Example];
}): Command {
  const { name, does, range, date, examples } = about;
  const others = ["today", "day", "week", "month"].filter((other) => other !== name);
  return {
    name,
    does,
    options: [{ name: "date", value: "date", does: date }],
    examples,
    refusals: [
      {
        when: "The date isn't one, such as 2026-02-30 or tomorrow",
        whatToDo: "Write it with numbers, year first. foyer calendar today says which day it is.",
      },
      notConnected,
      shareUsedUp,
    ],
    related: others.map((other) => `calendar ${other}`),
    async run(given, on) {
      const asked = {
        range,
        date: typeof given.date === "string" ? given.date : "",
      } satisfies GetRangeRequestJson;
      const json = await call<GetRangeResponseJson>(on, "CalendarService/GetRange", asked, {
        invalid_argument: `foyer calendar ${name} --help`,
      });
      return { json, text: rangeWords(json) };
    },
  };
}

function rangeWords(json: GetRangeResponseJson): string {
  const { today = "", days = [], lasting = [], leavesOutGoogle } = json;
  const [first = "", last = ""] = [days[0]?.day, days.at(-1)?.day];
  const full = days.filter(({ entries = [] }) => entries.length > 0);
  const isOneDay = first === last;
  const asked = isOneDay ? dayWords(first) : `${dayWords(first)} to ${dayWords(last)}`;
  return sections(
    isOneDay && first === today ? `${asked}, today.` : `${asked}. Today is ${dayWords(today)}.`,
    lasting.length > 0 &&
      titled(
        "Lasting several days",
        lasting.map(({ item, event = {} }) => (item ? itemElsewhere(item) : eventOn("", event))),
      ),
    ...full.map(({ day: on = "", entries = [] }) => {
      const words = entries.map((entry) => entryOn(on, entry));
      return isOneDay ? words.join("\n") : titled(dayWords(on), words);
    }),
    full.length === 0
      ? `Nothing${lasting.length > 0 ? " else" : ""} is on.`
      : full.length < days.length && "Nothing is on the other days.",
    leavesOutGoogle &&
      "Your other Google calendars aren't here, since Settings leaves them out of the month. foyer calendar week has them.",
  );
}

function entryOn(day: string, { item, event = {} }: CalendarEntryJson): string {
  return item ? itemOn(day, item) : eventOn(day, event);
}

function itemOn(day: string, item: ItemJson): string {
  const isThen = isOn(day, item.when);
  return besideId(
    item.id,
    detailed(
      `${isThen ? timeOn(day, item.when) : ""}${itemMark(item)}`,
      !isThen && item.when && whenWords(item.when),
      ...stateOf(item),
      placeOf(item),
      !item.shared && "only you see it",
    ),
  );
}

function eventOn(day: string, { title, calendar, when }: GoogleEventJson): string {
  const text = `${timeOn(day, when)}▸ ${title || noName}`;
  return besideId(`Google: ${calendar}`, text);
}

function timeOn(day: string, when: WhenJson = {}): string {
  const words = isOn(day, when) ? hoursWords(when) : whenWords(when);
  return words && `${words} `;
}

function isOn(day: string, when: WhenJson = {}): boolean {
  return when.starts?.startsWith(day) === true;
}

const googleStates: Record<GoogleStateJson, string> = {
  GOOGLE_STATE_UNSPECIFIED: "Foyer didn't say whether Google Calendar is connected.",
  GOOGLE_STATE_OFF: "Google Calendar isn't connected. You can turn it on in Foyer's Settings.",
  GOOGLE_STATE_CONNECTED: "Google Calendar is connected, and has what's on Foyer's calendar.",
  GOOGLE_STATE_NEEDS_CONNECTING_AGAIN:
    "Google stopped letting Foyer in. Connect Google Calendar again in Foyer's Settings.",
  GOOGLE_STATE_CALENDAR_REFUSED:
    "Google Calendar is connected, but Google hasn't let Foyer make its calendar yet. Foyer keeps trying.",
  GOOGLE_STATE_UNAVAILABLE: "This household can't connect Google Calendar.",
};
