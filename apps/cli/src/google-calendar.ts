import type {
  ConnectGoogleResponseJson,
  GetGoogleResponseJson,
  GoogleCalendarJson,
  GoogleStateJson,
  ListOthersResponseJson,
  SetOtherRequestJson,
  SetOtherResponseJson,
  SetOthersInMonthRequestJson,
  SetOthersInMonthResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/calendar_pb";
import { call } from "./api.ts";
import { tryAgain } from "./changing.ts";
import type { Answer, Command, Refusal, Taken } from "./command.ts";
import { detailed } from "./describe-items.ts";
import { eitherOf, mistyped } from "./options.ts";
import { notConnected, shareUsedUp } from "./refusals.ts";
import type { Surroundings } from "./surroundings.ts";

const other: Taken = {
  name: "calendar",
  does: "The calendar's name or id, as foyer calendar google list gives them.",
  many: true,
};

const notLetIn: Refusal = {
  when: "Google Calendar isn't connected, or you didn't let Foyer see your other calendars",
  whatToDo: "Connect it with foyer calendar google connect, and let Foyer see them there.",
};

const noAnswer: Refusal = {
  when: "Google doesn't answer",
  whatToDo: "Try again in a moment.",
};

const notCalledThat: Refusal = {
  when: "None of your other calendars is called that, or several are",
  whatToDo: "Name it by its id, which foyer calendar google list gives.",
};

const googleStatus: Command = {
  name: "google status",
  kind: "look",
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
  related: ["calendar google list", "calendar google connect", "calendar google month"],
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
  kind: "look",
  does: "Lists the other calendars in your Google account, and which ones Foyer shows.",
  options: [],
  examples: [
    {
      run: "foyer calendar google list",
      answer: `- [x] Work · shows in Foyer · c_188f0c4d7b2e95a6@group.calendar.google.com
- [ ] Football · doesn't show · says only when you're busy · c_5a93e61b0d7c42f8@group.calendar.google.com`,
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
  refusals: [notLetIn, noAnswer, notConnected, shareUsedUp],
  related: ["calendar google show", "calendar google status"],
  async run(_, on) {
    const json = await call<ListOthersResponseJson>(
      on,
      "CalendarService/ListOthers",
      {},
      {
        failed_precondition: "foyer calendar google status",
      },
    );
    const calendars = (json.calendars ?? []).map(calendarWords);
    return { json, text: calendars.join("\n") || "Your Google account has no other calendars." };
  },
};

const connect: Command = {
  name: "google connect",
  kind: "change",
  does: "Starts connecting your Google Calendar, which you finish on Google's page.",
  options: [],
  examples: [
    {
      run: "foyer calendar google connect",
      answer: `Nothing is connected yet. Open this within 10 minutes, and let Foyer in with the Google account you sign in to Foyer with:
https://accounts.google.com/o/oauth2/v2/auth?client_id=…
foyer calendar google status says whether it worked.`,
    },
    {
      run: "foyer calendar google connect --json",
      answer: `{
  "address": "https://accounts.google.com/o/oauth2/v2/auth?client_id=…"
}`,
    },
  ],
  refusals: [
    {
      when: "This Foyer can't connect Google Calendar, as one that holds only a copy can't",
      whatToDo: "Leave it. No command changes that.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["calendar google status", "calendar google disconnect"],
  async run(_, on) {
    const json = await call<ConnectGoogleResponseJson>(
      on,
      "CalendarService/ConnectGoogle",
      {},
      off,
    );
    return {
      json,
      text: `Nothing is connected yet. Open this within 10 minutes, and let Foyer in with the Google account you sign in to Foyer with:\n${json.address}\nfoyer calendar google status says whether it worked.`,
    };
  },
};

const disconnect: Command = {
  name: "google disconnect",
  kind: "change",
  does: "Turns Google Calendar off for you, and deletes the calendar that Foyer made there, with what was added to it.",
  options: [],
  examples: [
    {
      run: "foyer calendar google disconnect",
      answer: `Google Calendar is off. The calendar that Foyer made there is deleted, with the guests, places and reminders added to it, and nothing in Foyer changed.
foyer calendar google connect turns it on again, without what was added there.`,
    },
    { run: "foyer calendar google disconnect --json", answer: `{}` },
  ],
  refusals: [
    { when: "Google Calendar isn't connected", whatToDo: "Leave it. Nothing is on to turn off." },
    notConnected,
    shareUsedUp,
  ],
  related: ["calendar google connect", "calendar google status"],
  async run(_, on) {
    const json = await call<object>(on, "CalendarService/DisconnectGoogle", {}, off);
    return {
      json,
      text: "Google Calendar is off. The calendar that Foyer made there is deleted, with the guests, places and reminders added to it, and nothing in Foyer changed.\nfoyer calendar google connect turns it on again, without what was added there.",
    };
  },
};

const show: Command = {
  name: "google show",
  kind: "change",
  does: "Shows one of your other Google calendars in Foyer, where only you see it.",
  takes: other,
  options: [],
  examples: [
    {
      run: "foyer calendar google show Football",
      answer: `- [x] Football · shows in Foyer · says only when you're busy · c_5a93e61b0d7c42f8@group.calendar.google.com`,
    },
    {
      run: "foyer calendar google show c_5a93e61b0d7c42f8@group.calendar.google.com --json",
      answer: `{
  "calendar": {
    "id": "c_5a93e61b0d7c42f8@group.calendar.google.com",
    "name": "Football",
    "shown": true,
    "busyOnly": true
  }
}`,
    },
  ],
  refusals: [notCalledThat, notLetIn, noAnswer, notConnected, shareUsedUp],
  related: ["calendar google hide", "calendar google list", "calendar week"],
  run: ({ calendar }, on) => setOther({ calendar: String(calendar), shown: true }, on),
};

const hide: Command = {
  name: "google hide",
  kind: "change",
  does: "Stops showing one of your other Google calendars in Foyer.",
  takes: other,
  options: [],
  examples: [
    {
      run: "foyer calendar google hide Work",
      answer: `- [ ] Work · doesn't show · c_188f0c4d7b2e95a6@group.calendar.google.com`,
    },
    {
      run: "foyer calendar google hide Work --json",
      answer: `{
  "calendar": {
    "id": "c_188f0c4d7b2e95a6@group.calendar.google.com",
    "name": "Work"
  }
}`,
    },
  ],
  refusals: [notCalledThat, notLetIn, noAnswer, notConnected, shareUsedUp],
  related: ["calendar google show", "calendar google list"],
  run: ({ calendar }, on) => setOther({ calendar: String(calendar), shown: false }, on),
};

const month: Command = {
  name: "google month",
  kind: "change",
  does: "Shows your other Google calendars in the month too, or leaves them out of it.",
  options: [
    { name: "show", does: "Shows them in the month, as in days and weeks." },
    { name: "hide", does: "Leaves them out of the month. Days and weeks still have them." },
  ],
  examples: [
    {
      run: "foyer calendar google month --show",
      answer: `The month has the other Google calendars that Foyer shows you.
foyer calendar google month --hide leaves them out again.`,
    },
    { run: "foyer calendar google month --hide --json", answer: `{}` },
  ],
  refusals: [
    {
      when: "Google Calendar isn't connected",
      whatToDo:
        "Connect it with foyer calendar google connect. There's nothing to show until then.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["calendar month", "calendar google show", "calendar google status"],
  async run(given, on) {
    const shown = eitherOf(given, "show", "hide", "calendar google month");
    if (shown === undefined) {
      throw mistyped("Say which with --show or --hide.", "calendar google month");
    }
    const asked = { shown } satisfies SetOthersInMonthRequestJson;
    const json = await tryAgain(on, () =>
      call<SetOthersInMonthResponseJson>(on, "CalendarService/SetOthersInMonth", asked, off),
    );
    return {
      json,
      text: shown
        ? "The month has the other Google calendars that Foyer shows you.\nfoyer calendar google month --hide leaves them out again."
        : "The month leaves out your other Google calendars. Days and weeks still have them.\nfoyer calendar google month --show puts them back.",
    };
  },
};

/** The commands about the member's Google Calendar. */
export const googleCalendar: readonly Command[] = [
  googleStatus,
  googleList,
  connect,
  disconnect,
  show,
  hide,
  month,
];

const off = { failed_precondition: "foyer calendar google status" };

async function setOther(asked: SetOtherRequestJson, on: Surroundings): Promise<Answer> {
  const next = {
    ...off,
    not_found: "foyer calendar google list",
    invalid_argument: "foyer calendar google list",
  };
  const json = await tryAgain(on, () =>
    call<SetOtherResponseJson>(on, "CalendarService/SetOther", asked, next),
  );
  return { json, text: calendarWords(json.calendar ?? {}) };
}

function calendarWords({ id, name = "", shown, busyOnly }: GoogleCalendarJson): string {
  return detailed(
    `- [${shown ? "x" : " "}] ${name}`,
    shown ? "shows in Foyer" : "doesn't show",
    busyOnly && "says only when you're busy",
    id,
  );
}

const googleStates: Record<GoogleStateJson, string> = {
  GOOGLE_STATE_UNSPECIFIED: "Foyer didn't say whether Google Calendar is connected.",
  GOOGLE_STATE_OFF:
    "Google Calendar isn't connected. Connect it with foyer calendar google connect.",
  GOOGLE_STATE_CONNECTED: "Google Calendar is connected, and has what's on Foyer's calendar.",
  GOOGLE_STATE_NEEDS_CONNECTING_AGAIN:
    "Google stopped letting Foyer in. Connect it again with foyer calendar google connect.",
  GOOGLE_STATE_CALENDAR_REFUSED:
    "Google Calendar is connected, but Google hasn't let Foyer make its calendar yet. Foyer keeps trying.",
  GOOGLE_STATE_UNAVAILABLE: "This household can't connect Google Calendar.",
};
