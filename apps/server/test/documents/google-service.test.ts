import { reset, runInDurableObject } from "cloudflare:test";
import { env, exports, withEnv } from "cloudflare:workers";
import { Code, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { newId } from "@foyer/shared/documents";
import {
  ConnectingApp,
  GoogleCalendarService,
  GoogleConnectionState,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Documents } from "../../src/documents/documents";
import { fakeGoogle } from "../../src/fake-google";
import worker from "../../src/index";
import { change, type Device, itemCreate, join, makeSpace, theStore } from "./device";
import { allScopes, passTime, readGoogle, work, workNext } from "./google";
import { closeApps, OpenApp, request, type SignedIn, signIn } from "./open-app";

let ana: SignedIn;
let device: Device;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2054, 11, 22, 9) });
  fakeGoogle.reset();
  ana = await signIn("member@example.com");
  device = await join("Ana", ana.memberId);
  await theStore().allowGoogleCalendar(true);
});

afterEach(async () => {
  await closeApps();
  await work();
  vi.useRealTimers();
  await reset();
});

function service(token: string | null, settings: Record<string, string> = {}) {
  const transport = createConnectTransport({
    baseUrl: "https://foyer.test",
    fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (token) headers.set("Authorization", `Bearer ${token}`);
      const called = new Request(input.toString(), { ...init, headers, redirect: "manual" });
      return withEnv({ ...env, ...settings }, () =>
        worker.fetch(called as Parameters<typeof worker.fetch>[0]),
      ) as Promise<Response>;
    },
  });
  return createClient(GoogleCalendarService, transport);
}

type Answer = Partial<{
  account: string;
  scope: string;
  code: string;
  state: string;
  error: string;
}>;

/** Follows the address Foyer gives to Google and back, as a browser with no session does. Gives
 *  where the person ends up. */
async function connect(app: ConnectingApp, answer: Answer = {}, minutes = 0): Promise<string> {
  const { address } = await service(ana.token).startConnecting({ app, timeZone: "Europe/Madrid" });
  passTime(minutes * 60_000);
  const asked = new URL(address).searchParams;
  const { error, state = asked.get("state") ?? "" } = answer;
  const account = answer.account ?? asked.get("login_hint") ?? "";
  const code = fakeGoogle.codeFor(account, answer.scope ?? asked.get("scope") ?? "");
  const back = new URLSearchParams({ state, ...(error ? { error } : { code }) });
  const { pathname } = new URL(asked.get("redirect_uri") ?? "");
  const response = await request(`${pathname}?${back}`, null);
  await work();
  return response.headers.get("Location") ?? "";
}

async function state(): Promise<GoogleConnectionState | undefined> {
  await device.sync();
  return device.googleConnections.get(ana.memberId)?.state;
}

const settings = "https://foyer.test/new/settings";

describe("connecting Google Calendar", () => {
  it("asks for everything at once, from the account the member signs in with", async () => {
    const { address } = await service(ana.token).startConnecting({
      app: ConnectingApp.WEB,
      timeZone: "Europe/Madrid",
    });

    const asked = new URL(address).searchParams;
    const scopes = (asked.get("scope") ?? "").split(" ");
    expect(scopes).toEqual(expect.arrayContaining(allScopes.split(" ")));
    expect(asked.get("login_hint")).not.toBe("");
  });

  it("returns to the app it was started from, connected", async () => {
    expect(await connect(ConnectingApp.WEB)).toBe(settings);
    expect(await state()).toBe(GoogleConnectionState.CONNECTED);
    expect(await connect(ConnectingApp.IPAD)).toBe("foyer://google-calendar");
  });

  it("says why it didn't work, and changes nothing", async () => {
    const other = await connect(ConnectingApp.WEB, { account: "someone-else" });
    expect(other).toBe(`${settings}?google-calendar-error=other-account`);
    const refused = await connect(ConnectingApp.IPAD, { scope: "openid" });
    expect(refused).toBe("foyer://google-calendar?error=no-access");
    expect(await state()).toBeUndefined();
  });

  it("returns without an error when the person changes their mind at Google", async () => {
    expect(await connect(ConnectingApp.WEB, { error: "access_denied" })).toBe(settings);
    expect(await state()).toBeUndefined();
  });

  it("only takes a return it asked for, in the last 10 minutes", async () => {
    const failed = `${settings}?google-calendar-error=failed`;
    expect(await connect(ConnectingApp.WEB, {}, 11)).toBe(failed);
    const forged = btoa(JSON.stringify({ memberId: ana.memberId, app: "web", expiresAt: 9e15 }));
    expect(await connect(ConnectingApp.WEB, { state: `foyer-calendar.${forged}.AAAA` })).toBe(
      failed,
    );
    expect(await state()).toBeUndefined();
  });

  it("is refused for a time zone or an app that doesn't exist", async () => {
    const { startConnecting } = service(ana.token);
    const app = ConnectingApp.WEB;
    for (const asked of [{ app, timeZone: "Madrid" }, { app, timeZone: "" }, { timeZone: "UTC" }]) {
      await expect(startConnecting(asked)).rejects.toMatchObject({ code: Code.InvalidArgument });
    }
  });

  it("isn't possible on a backend without Google", async () => {
    const without = { DEV_SIGN_IN: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" };
    const asked = { app: ConnectingApp.WEB, timeZone: "UTC" };

    await expect(service(ana.token, without).startConnecting(asked)).rejects.toMatchObject({
      code: Code.FailedPrecondition,
    });
  });
});

describe("a preview that holds a copy of the household's data", () => {
  const holdingACopy = { HOLDS_COPY: "1" };
  const onThePreview = <Answer>(ask: (store: Documents) => Promise<Answer>) =>
    runInDurableObject(theStore(), (_, state) =>
      ask(new Documents(state, { ...env, ...holdingACopy })),
    );

  it("doesn't send anyone to Google, for the first time or to connect again", async () => {
    const { startConnecting } = service(ana.token, holdingACopy);
    const asked = { app: ConnectingApp.WEB, timeZone: "Europe/Madrid" };

    await expect(startConnecting(asked)).rejects.toMatchObject({ code: Code.PermissionDenied });

    await connect(ConnectingApp.WEB);
    fakeGoogle.revokeAccessOf([...fakeGoogle.calendars.values()][0]?.subject ?? "");
    await readGoogle();
    expect(await state()).toBe(GoogleConnectionState.NEEDS_CONNECTING_AGAIN);
    await expect(startConnecting(asked)).rejects.toMatchObject({ code: Code.PermissionDenied });
  });

  it("takes no access that Google sends back", async () => {
    const subject = "dev:member@example.com";
    const given = {
      subject,
      code: fakeGoogle.codeFor(subject, allScopes),
      codeVerifier: "verifier",
      redirectUri: "https://foyer.test/auth/google/callback",
      timeZone: "Europe/Madrid",
    };

    expect(await onThePreview((store) => store.connectGoogle(ana.memberId, given))).toBe("failed");
    await work();

    expect(await state()).toBeUndefined();
    expect(fakeGoogle.calendars.size).toBe(0);
  });

  it("takes no access from today's app when the switch turns Google Calendar on", async () => {
    await theStore().allowGoogleCalendar(false);
    const connection = {
      member_id: ana.memberId,
      refresh_token: "given in today's app",
      scopes: allScopes,
      time_zone: "Europe/Madrid",
      connected: 1,
    };

    await onThePreview((store) =>
      store.turnOnGoogle({ connections: [connection], otherCalendars: [] }),
    );

    expect(await theStore().googleStanding()).toMatchObject({ on: true, people: 0 });
  });
});

describe("the Google Calendar service", () => {
  const calls = (token: string | null) => {
    const client = service(token);
    return [
      () => client.startConnecting({ app: ConnectingApp.WEB, timeZone: "UTC" }),
      () => client.turnOff({}),
      () => client.listOtherCalendars({}),
      () => client.showOtherCalendar({ googleCalendarId: "any" }),
      () => client.hideOtherCalendar({ otherCalendarId: "any" }),
      () => client.setOthersInMonth({ shown: true }),
    ];
  };

  it("is refused without a session", async () => {
    for (const call of calls(null)) {
      await expect(call()).rejects.toMatchObject({ code: Code.Unauthenticated });
    }
  });

  it("is refused while the household can't turn on Google Calendar", async () => {
    await theStore().allowGoogleCalendar(false);

    for (const call of calls(ana.token)) {
      await expect(call()).rejects.toMatchObject({ code: Code.FailedPrecondition });
    }
  });

  it("turns it off", async () => {
    await connect(ConnectingApp.WEB);

    await service(ana.token).turnOff({});

    expect(await state()).toBeUndefined();
  });

  it("lists the member's other calendars, and shows and hides one", async () => {
    await connect(ConnectingApp.WEB);
    const subject = [...fakeGoogle.calendars.values()][0]?.subject ?? "";
    const googleCalendarId = fakeGoogle.addOtherCalendar(subject, "Work");
    const { listOtherCalendars, showOtherCalendar, hideOtherCalendar } = service(ana.token);
    const listed = async () => {
      const { calendars } = await listOtherCalendars({});
      return calendars.map(({ name, otherCalendarId }) => [name, otherCalendarId]);
    };
    expect(await listed()).toEqual([["Work", ""]]);

    const { otherCalendarId } = await showOtherCalendar({ googleCalendarId });
    expect(await listed()).toEqual([["Work", otherCalendarId]]);

    await hideOtherCalendar({ otherCalendarId });
    expect(await listed()).toEqual([["Work", ""]]);
  });

  it("shows the member's other calendars in the month, and no longer", async () => {
    const isInMonth = async () => {
      await device.sync();
      return device.googleConnections.get(ana.memberId)?.othersInMonth;
    };
    const { setOthersInMonth } = service(ana.token);
    await connect(ConnectingApp.WEB);
    expect(await isInMonth()).toBe(false);

    await setOthersInMonth({ shown: true });
    expect(await isInMonth()).toBe(true);

    await setOthersInMonth({ shown: false });
    expect(await isInMonth()).toBe(false);
  });

  it("says why it can't show a calendar", async () => {
    const show = (googleCalendarId: string) =>
      service(ana.token).showOtherCalendar({ googleCalendarId });
    await expect(show("work")).rejects.toMatchObject({ code: Code.PermissionDenied });

    await connect(ConnectingApp.WEB);
    await expect(show("not-there")).rejects.toMatchObject({ code: Code.NotFound });

    vi.spyOn(console, "error").mockImplementation(() => {});
    fakeGoogle.down = true;
    await expect(show("work")).rejects.toMatchObject({ code: Code.Unavailable });
    fakeGoogle.down = false;
  });
});

describe("while the member has Foyer open", () => {
  const dentist = {
    summary: "Dentist",
    start: { dateTime: "2054-12-24T09:00:00Z" },
    end: { dateTime: "2054-12-24T09:30:00Z" },
  };
  const foyers = () => [...fakeGoogle.calendars.keys()][0] ?? "";
  const titles = ({ state }: OpenApp) => [...state.rows.item.values()].map(({ title }) => title);

  it("shows what's added in Google within a minute, and within 15 while they don't", async () => {
    await connect(ConnectingApp.WEB);
    fakeGoogle.addEvent(foyers(), dentist);
    passTime(2 * 60_000);
    await work();
    await device.sync();
    expect([...device.items.values()].map(({ title }) => title)).not.toContain("Dentist");
    passTime(13 * 60_000);
    await work();
    await device.sync();
    expect([...device.items.values()].map(({ title }) => title)).toContain("Dentist");

    const app = await OpenApp.open(ana);
    fakeGoogle.addEvent(foyers(), { ...dentist, summary: "Doctor" });
    passTime(60_000);
    await work();
    await app.shows(() => expect(titles(app)).toContain("Doctor"));
  });

  it("leaves a title alone while someone writes in it, and changes it after", async () => {
    await connect(ConnectingApp.WEB);
    const app = await OpenApp.open(ana);
    fakeGoogle.addEvent(foyers(), dentist);
    passTime(60_000);
    await work();
    await app.shows(() => expect(titles(app)).toContain("Dentist"));
    const [event] = fakeGoogle.eventsOf(foyers());
    const itemId = [...app.state.rows.item.values()].find(({ title }) => title === "Dentist")?.id;

    const writing = app.write(itemId ?? "");
    await app.sent();
    fakeGoogle.changeEvent(foyers(), event?.id ?? "", { summary: "Doctor" });
    passTime(60_000);
    await work();
    await device.sync();
    expect(device.items.get(itemId ?? "")?.title).toBe("Dentist");

    writing.leave();
    await app.sent();
    passTime(2 * 60_000);
    await work();
    await app.shows(() => expect(titles(app)).toContain("Doctor"));
  });
});

describe("a calendar Google refuses to make", () => {
  it("shows as refused in the open app until it's made, and is asked for less and less often", async () => {
    const tries: number[] = [];
    vi.spyOn(console, "error").mockImplementation(() => tries.push(Date.now()));
    fakeGoogle.refuseCalendars(true);
    const app = await OpenApp.open(ana);
    const shows = (wanted: GoogleConnectionState) =>
      app.shows(({ rows }) => expect(rows.googleConnection.get(ana.memberId)?.state).toBe(wanted));

    await connect(ConnectingApp.WEB);
    await shows(GoogleConnectionState.CALENDAR_REFUSED);
    while (tries.length < 10) await workNext();
    const waits = tries.slice(1).map((tried, index) => tried - (tries[index] ?? 0));
    const minutes = waits.map((wait) => Math.round(wait / 60_000));
    expect(minutes).toEqual([1, 1, 2, 4, 8, 16, 32, 60, 60]);

    fakeGoogle.refuseCalendars(false);
    await workNext();
    await shows(GoogleConnectionState.CONNECTED);
    expect([...fakeGoogle.calendars.values()].map(({ name }) => name)).toEqual(["Foyer"]);
  });
});

describe("someone who leaves the household", () => {
  it("keeps their calendar as it was, and Foyer no longer has access to it", async () => {
    ana = await signIn("flatmate@example.com");
    device = await join("Flo", ana.memberId);
    await connect(ConnectingApp.WEB);
    const spaceId = await makeSpace(device, "Home");
    const itemId = newId();
    const when = { starts: "2054-12-23T20:30", ends: "", timeZone: "" };
    await device.make(itemCreate(itemId, spaceId, { title: "Dinner", when }));
    await work();
    const [calendar] = [...fakeGoogle.calendars.values()];
    const titles = () => [...(calendar?.events.values() ?? [])].map(({ summary }) => summary);
    expect(titles()).toEqual(["Dinner"]);

    await env.HOUSEHOLD.getByName("household").removeFromAllowlistLocally("flatmate@example.com");
    await readGoogle();
    await device.make(change("itemSetTitle", { itemId, title: "Supper" }));
    await work();

    expect(titles()).toEqual(["Dinner"]);
    expect(fakeGoogle.hasAccess(calendar?.subject ?? "")).toBe(false);
  });
});

describe("the local address that lets the household turn on Google Calendar", () => {
  const visit = (origin: string, token: string | null, query = "") =>
    exports.default.fetch(
      new Request(`${origin}/auth/dev/allow-google-calendar${query}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        redirect: "manual",
      }),
    );

  it("answers someone signed in on this computer", async () => {
    const local = "http://localhost:8787";
    const allowed = () => theStore().allowsGoogleCalendar();

    expect((await visit(local, null, "?allowed=no")).status).toBe(401);
    expect(await allowed()).toBe(true);

    const { status, headers } = await visit(local, ana.token, "?allowed=no");
    expect([status, headers.get("Location")]).toEqual([302, `${local}/new/settings`]);
    expect(await allowed()).toBe(false);
    await visit(local, ana.token);
    expect(await allowed()).toBe(true);
  });

  it("does nothing anywhere else", async () => {
    await theStore().allowGoogleCalendar(false);

    await visit("https://foyer.test", ana.token);

    expect(await theStore().allowsGoogleCalendar()).toBe(false);
  });
});

describe("the local address that connects a member to the fake Google", () => {
  const visit = (email: string, origin = "http://localhost:8787", method = "POST") =>
    exports.default.fetch(
      new Request(
        `${origin}/auth/dev/connect-google-calendar?email=${email}&time-zone=Europe/Madrid`,
        { method, redirect: "manual" },
      ),
    );

  it("connects them as Google's own page would, and lets the household use Google", async () => {
    await theStore().allowGoogleCalendar(false);

    const { status } = await visit("member@example.com");

    expect(status).toBe(204);
    expect(await state()).toBe(GoogleConnectionState.CONNECTED);
    expect(await theStore().allowsGoogleCalendar()).toBe(true);
  });

  it("does nothing anywhere else, for anyone else, or unless it's a POST", async () => {
    const elsewhere = await visit("member@example.com", "https://foyer.test");
    const stranger = await visit("stranger@example.com");
    const asked = await visit("member@example.com", undefined, "GET");

    expect([elsewhere.status, stranger.status, asked.status]).toEqual([404, 400, 405]);
    expect(await state()).toBeUndefined();
  });
});
