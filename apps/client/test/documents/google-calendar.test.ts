import { create } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import {
  GoogleConnectionSchema,
  GoogleConnectionState,
  type ListedCalendar,
  ListedCalendarSchema,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { HouseholdSchema } from "@foyer/shared/gen/foyer/documents/v1/household_pb";
import { beforeEach, describe, expect, it } from "vitest";
import {
  connectingProblem,
  GoogleCalendar,
  googleStateOf,
  shownWords,
} from "../../src/documents/settings/google-calendar";
import { whatNeedsALook } from "../../src/documents/settings/needs";
import { noRows, type Rows } from "../../src/documents/sync/rows";

class PretendGoogle {
  readonly shown = new Map<string, string>();
  names = new Map([
    ["work", "Ana’s work"],
    ["football", "Football"],
  ]);
  fails: Error | null = null;
  isOn = true;
  /** What it was told of the month, in order. */
  readonly inMonth: boolean[] = [];
  leftFor: string | null = null;
  #held: Promise<void> | null = null;
  #letGo = () => {};

  holdAnswers(): void {
    this.#held = new Promise((letGo) => {
      this.#letGo = letGo;
    });
  }

  letAnswersGo(): void {
    this.#held = null;
    this.#letGo();
  }

  calendar(): GoogleCalendar {
    return new GoogleCalendar(
      {
        startConnecting: (timeZone) => this.#answer(() => `https://google.example/${timeZone}`),
        turnOff: () =>
          this.#answer(() => {
            this.isOn = false;
          }),
        listOtherCalendars: () => this.#answer(() => this.#listed()),
        showOtherCalendar: (googleId) =>
          this.#answer(() => {
            this.shown.set(googleId, `shown-${googleId}`);
            return `shown-${googleId}`;
          }),
        hideOtherCalendar: (otherId) =>
          this.#answer(() => {
            for (const [googleId, id] of this.shown)
              if (id === otherId) this.shown.delete(googleId);
          }),
        setOthersInMonth: (shown) =>
          this.#answer(() => {
            this.inMonth.push(shown);
          }),
      },
      (address) => {
        this.leftFor = address;
      },
    );
  }

  async #answer<Answer>(answer: () => Answer): Promise<Answer> {
    const { fails } = this;
    const answered = fails ? null : answer();
    await this.#held;
    if (fails) throw fails;
    return answered as Answer;
  }

  #listed(): ListedCalendar[] {
    return [...this.names].map(([googleCalendarId, name]) => {
      const otherCalendarId = this.shown.get(googleCalendarId) ?? "";
      return create(ListedCalendarSchema, { googleCalendarId, name, otherCalendarId });
    });
  }
}

let google: PretendGoogle;
let calendar: GoogleCalendar;
beforeEach(() => {
  google = new PretendGoogle();
  calendar = google.calendar();
});

const shownNames = () =>
  calendar.others
    .get()
    .calendars?.filter(({ shown }) => shown)
    .map(({ name }) => name);

describe("turning Google Calendar on and off", () => {
  it("switches on at once and leaves for Google, with the time zone here", async () => {
    const connecting = calendar.connect("Europe/Madrid");
    expect(calendar.turning.get()).toBe(true);
    await connecting;
    expect(google.leftFor).toBe("https://google.example/Europe/Madrid");
  });

  it("asks Google only once, however often the switch is tapped", async () => {
    await Promise.all([calendar.connect("Europe/Madrid"), calendar.connect("Europe/Lisbon")]);
    expect(google.leftFor).toBe("https://google.example/Europe/Madrid");
  });

  it("goes back and says so when it can't leave for Google, until the next try", async () => {
    google.fails = new Error("offline");
    await calendar.connect("Europe/Madrid");
    expect(calendar.turning.get()).toBeNull();
    expect(calendar.problem.get()).toBe("Connecting didn’t work. Try again.");
    google.fails = null;
    await calendar.connect("Europe/Madrid");
    expect(calendar.problem.get()).toBeNull();
  });

  it("says that a preview with a copy of the household's data doesn't connect", async () => {
    google.fails = new ConnectError("no", Code.PermissionDenied);
    await calendar.connect("Europe/Madrid");
    expect(google.leftFor).toBeNull();
    expect(calendar.turning.get()).toBeNull();
    expect(calendar.problem.get()).toMatch(/copy of your household’s data/);
  });

  it("switches off at once, and forgets the other calendars", async () => {
    await calendar.read();
    const turning = calendar.turnOff();
    expect(calendar.turning.get()).toBe(false);
    await turning;
    expect(google.isOn).toBe(false);
    expect(calendar.others.get().calendars).toBeNull();
  });

  it("goes back and says so when turning it off didn't work", async () => {
    google.fails = new Error("offline");
    await calendar.turnOff();
    expect(calendar.turning.get()).toBeNull();
    expect(calendar.problem.get()).toBe("Turning it off didn’t work. Try again.");
  });

  it("follows the household again once it says how it is", async () => {
    await calendar.turnOff();
    calendar.settled();
    expect(calendar.turning.get()).toBeNull();
  });

  it("no longer says what went wrong once someone has left Settings", async () => {
    google.fails = new Error("offline");
    await calendar.turnOff();
    calendar.left();
    expect(calendar.problem.get()).toBeNull();
  });
});

describe("a person's other calendars", () => {
  it("says which there are, and which show here", async () => {
    google.shown.set("football", "shown-football");
    await calendar.read();
    expect(calendar.others.get()).toEqual({
      calendars: [
        { googleId: "work", name: "Ana’s work", shown: false },
        { googleId: "football", name: "Football", shown: true },
      ],
      problem: null,
    });
  });

  it("keeps the last list when they can't be read, and tells a refusal from a failure", async () => {
    await calendar.read();
    const { calendars } = calendar.others.get();
    google.fails = new Error("offline");
    await calendar.read();
    expect(calendar.others.get()).toEqual({ calendars, problem: "failed" });
    google.fails = new ConnectError("no", Code.PermissionDenied);
    await calendar.read();
    expect(calendar.others.get().problem).toBe("not-allowed");
    google.fails = null;
    await calendar.read();
    expect(calendar.others.get().problem).toBeNull();
  });

  it("shows and hides one at once", async () => {
    await calendar.read();
    const showing = calendar.show("work", true);
    expect(shownNames()).toEqual(["Ana’s work"]);
    expect(await showing).toBe(true);
    expect([...google.shown.keys()]).toEqual(["work"]);
    expect(await calendar.show("work", false)).toBe(true);
    expect(shownNames()).toEqual([]);
    expect([...google.shown.keys()]).toEqual([]);
  });

  it("puts a switch back when it didn't work", async () => {
    await calendar.read();
    await calendar.show("football", true);
    google.fails = new Error("offline");
    expect(await calendar.show("work", true)).toBe(false);
    expect(await calendar.show("football", false)).toBe(false);
    expect(shownNames()).toEqual(["Football"]);
  });

  it.each([
    [[true, false], []],
    [[true, false, true], ["work"]],
  ])("ends as someone last left it, however fast they change their mind: %j", async (all, ends) => {
    await calendar.read();
    await Promise.all(all.map((shown) => calendar.show("work", shown)));
    expect([...google.shown.keys()]).toEqual(ends);
    expect(shownNames()).toHaveLength(ends.length);
  });

  it("isn't put back by a list read before the change", async () => {
    await calendar.read();
    google.holdAnswers();
    const reading = calendar.read();
    const showing = calendar.show("work", true);
    google.letAnswersGo();
    await Promise.all([reading, showing]);
    expect(shownNames()).toEqual(["Ana’s work"]);
  });

  it("is forgotten once the person signs out, whatever was still being read", async () => {
    google.holdAnswers();
    const reading = calendar.read();
    calendar.signedOut();
    google.letAnswersGo();
    await reading;
    expect(calendar.others.get().calendars).toBeNull();
    await calendar.read();
    expect(calendar.others.get().calendars).toHaveLength(2);
  });
});

describe("showing the other calendars in the month", () => {
  it("switches at once, and follows the household again once it says so", async () => {
    google.holdAnswers();
    const showing = calendar.showInMonth(true);
    calendar.monthSettled();
    expect(calendar.inMonth.get()).toBe(true);
    google.letAnswersGo();
    expect(await showing).toBe(true);
    expect(google.inMonth).toEqual([true]);

    expect(calendar.inMonth.get()).toBe(true);
    calendar.monthSettled();
    expect(calendar.inMonth.get()).toBeNull();
  });

  it("goes back when it didn't work, and can be tried again", async () => {
    google.fails = new Error("offline");
    expect(await calendar.showInMonth(true)).toBe(false);
    expect(calendar.inMonth.get()).toBeNull();
    google.fails = null;
    expect(await calendar.showInMonth(true)).toBe(true);
    expect(google.inMonth).toEqual([true]);
  });

  it.each([[[true, false]], [[true, false, true]], [[false, true, false]]])(
    "ends as someone last left it, however fast they change their mind: %j",
    async (all) => {
      await Promise.all(all.map((shown) => calendar.showInMonth(shown)));
      expect(google.inMonth.at(-1)).toBe(all.at(-1));
      expect(calendar.inMonth.get()).toBe(all.at(-1));
    },
  );

  it("is forgotten once the person signs out", async () => {
    google.holdAnswers();
    const showing = calendar.showInMonth(true);
    calendar.signedOut();
    google.letAnswersGo();
    await showing;
    expect(calendar.inMonth.get()).toBeNull();
    expect(google.inMonth).toEqual([true]);
  });
});

describe("shownWords", () => {
  it("counts what shows of all there are", async () => {
    google.shown.set("work", "shown-work");
    await calendar.read();
    expect(shownWords(calendar.others.get(), 1)).toBe("1 of 2 shown");
  });

  it("says how many this device has while Google hasn't answered, and nothing for none", () => {
    expect(shownWords(calendar.others.get(), 2)).toBe("2 shown");
    expect(shownWords(calendar.others.get(), 0)).toBe("");
  });
});

describe("googleStateOf", () => {
  const rowsWith = (canTurnOn: boolean): Rows => ({
    ...noRows,
    household: create(HouseholdSchema, { googleCalendar: canTurnOn }),
    googleConnection: new Map([
      [
        "ana",
        create(GoogleConnectionSchema, {
          memberId: "ana",
          state: GoogleConnectionState.NEEDS_CONNECTING_AGAIN,
        }),
      ],
    ]),
  });

  it("is each member's own, and off until the household can turn it on", () => {
    expect(googleStateOf(rowsWith(true), "ana")).toBe(GoogleConnectionState.NEEDS_CONNECTING_AGAIN);
    expect(googleStateOf(rowsWith(true), "bruno")).toBeNull();
    expect(googleStateOf(rowsWith(false), "ana")).toBeNull();
    expect(googleStateOf(noRows, "ana")).toBeNull();
  });
});

describe("what someone reads when Google needs them", () => {
  it.each([
    ["other-account", /another Google account/],
    ["no-access", /allow all of it/],
    ["failed", /didn’t work/],
    ["from-a-later-foyer", /didn’t work/],
  ])("explains why connecting returned with %s", (error, words) => {
    expect(connectingProblem(error)).toMatch(words);
  });

  it("says in the menu what needs a look, and nothing when nothing does", () => {
    const [stopped, close] = ["Google Calendar needs connecting again", "close to today’s limit"];
    expect(whatNeedsALook({ isClose: false, isGoogleStopped: false })).toBeNull();
    expect(whatNeedsALook({ isClose: false, isGoogleStopped: true })).toBe(stopped);
    expect(whatNeedsALook({ isClose: true, isGoogleStopped: false })).toBe(close);
    expect(whatNeedsALook({ isClose: true, isGoogleStopped: true })).toBe(`${stopped}, ${close}`);
  });
});
