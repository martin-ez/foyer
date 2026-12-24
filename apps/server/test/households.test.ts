import { reset, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { Code, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { deviceParameter, newId, syncPath } from "@foyer/shared/documents";
import {
  ConnectingApp,
  GoogleCalendarService,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { afterEach, describe, expect, it } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import { householdNamed } from "../src/households";
import {
  backendUrl,
  captureClient,
  cookieSetBy,
  cookiesSetBy,
  localBackendUrl,
  locationOf,
  requestBackend,
  requestBackendWith,
  sessionClient,
  sessionCookieSetBy,
} from "./backend";
import { Device } from "./documents/device";
import { signIn } from "./documents/open-app";

afterEach(async () => {
  fakeGoogle.reset();
  await reset();
});

async function signInTo(household: string, email = "member@example.com"): Promise<string> {
  const returned = await requestBackend(
    `${localBackendUrl}/auth/dev?email=${email}&household=${household}`,
  );
  expect(locationOf(returned).toString()).toBe(`${localBackendUrl}/`);
  return cookiesOf(returned);
}

const memberAccount = "dev:member@example.com";

async function connectGoogleIn(
  household: string,
): Promise<{ cookies: string; returned: Response }> {
  const cookies = await signInTo(household);
  const calendars = createClient(
    GoogleCalendarService,
    createConnectTransport({
      baseUrl: localBackendUrl,
      fetch: (input, init) => requestBackend(input.toString(), init),
    }),
  );
  const { address } = await calendars.startConnecting(
    { app: ConnectingApp.WEB, timeZone: "Europe/Madrid" },
    { headers: { Cookie: cookies } },
  );
  const consent = await (await requestBackend(address, { headers: { Cookie: cookies } })).text();
  const [, choice = ""] = consent.match(/<a href="([^"]+)">Continue as /) ?? [];
  const returned = await requestBackend(choice.replaceAll("&amp;", "&"), {
    headers: { Cookie: cookies },
  });
  await runInDurableObject(householdNamed(household), (held) => held.alarm());
  return { cookies, returned };
}

function cookiesOf(response: Response): string {
  return cookiesSetBy(response)
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

function sessionWith(cookies: string) {
  return sessionClient({ baseUrl: localBackendUrl }).getSession(
    {},
    { headers: { Cookie: cookies } },
  );
}

async function memberIdWith(cookies: string): Promise<string> {
  return (await sessionWith(cookies)).member?.id ?? "";
}

function connectWith(cookies: string): Promise<Response> {
  return exports.default.fetch(
    new Request(`${localBackendUrl}${syncPath}?${deviceParameter}=${newId()}`, {
      headers: { Upgrade: "websocket", Cookie: cookies, Origin: localBackendUrl },
    }),
  );
}

async function seenIn(household: string, memberId: string): Promise<Device> {
  const device = new Device(memberId, householdNamed(household));
  await device.sync();
  return device;
}

async function membersIn(household: string, memberId: string): Promise<string[]> {
  return [...(await seenIn(household, memberId)).members.values()].map(({ name }) => name).sort();
}

describe("a household for each web check, on the local backend", () => {
  it("signs in to the household `household` names, which starts empty, and its cookie names it", async () => {
    const returned = await requestBackend(
      `${localBackendUrl}/auth/dev?email=member@example.com&household=check-1`,
    );

    const inTheOne = await signIn("housemate@example.com");

    expect(cookieSetBy(returned, "foyer_household")).toMatchObject({
      value: "check-1",
      path: "/",
      "max-age": "7776000",
      httponly: true,
      samesite: "Lax",
    });
    const memberId = await memberIdWith(cookiesOf(returned));
    expect(await membersIn("check-1", memberId)).toEqual(["member"]);
    expect(await membersIn("household", inTheOne.memberId)).toEqual(["housemate"]);
  });

  it("reaches only that household with the session's calls and sync connection", async () => {
    const first = await signInTo("check-1");
    const second = await signInTo("check-2");
    const firstSession = first.split("; ").find((cookie) => cookie.startsWith("foyer_session="));

    const inFirst = await sessionWith(first);
    const inSecond = await sessionWith(second);

    expect(inFirst.member?.name).toBe("member");
    expect(inSecond.member?.id).not.toBe(inFirst.member?.id);
    expect((await connectWith(first)).status).toBe(101);
    await expect(sessionWith(`${firstSession}; foyer_household=check-2`)).rejects.toMatchObject({
      rawMessage: "Nobody is signed in",
    });
    await expect(sessionWith(firstSession ?? "")).rejects.toMatchObject({
      rawMessage: "Nobody is signed in",
    });
  });

  it.each([
    ["an empty name", ""],
    ["a space", "check 1"],
    ["a slash", "../household"],
    ["an underscore", "check_1"],
    ["over 100 characters", "a".repeat(101)],
  ])("refuses a household's name with %s", async (_, name) => {
    const returned = await requestBackend(
      `${localBackendUrl}/auth/dev?email=member@example.com&household=${encodeURIComponent(name)}`,
    );

    expect(returned.status).toBe(400);
    expect(await returned.text()).toBe("A household's name is letters, digits and hyphens.");
    expect(sessionCookieSetBy(returned)).toBeUndefined();
  });

  it("keeps the iPad app in the one household", async () => {
    const returned = await requestBackend(
      `${localBackendUrl}/auth/dev?email=member@example.com&app=ipad&household=check-1`,
    );

    expect(returned.status).toBe(400);
    expect(await returned.text()).toBe("The iPad app signs in to the one household.");
  });

  it("signs in to the one household without `household`, removing the household's cookie", async () => {
    const returned = await requestBackend(`${localBackendUrl}/auth/dev?email=member@example.com`);

    const inTheOne = await signIn("housemate@example.com");

    expect(cookieSetBy(returned, "foyer_household")).toMatchObject({ value: "", "max-age": "0" });
    expect(await membersIn("household", inTheOne.memberId)).toEqual(["housemate", "member"]);
    expect((await sessionWith(cookiesOf(returned))).member?.name).toBe("member");
  });

  it("signs out of the household the session is in", async () => {
    const cookies = await signInTo("check-1");

    await sessionClient({ baseUrl: localBackendUrl }).signOut({}, { headers: { Cookie: cookies } });

    await expect(sessionWith(cookies)).rejects.toMatchObject({ rawMessage: "Nobody is signed in" });
  });

  it("captures with a key made in the household into that household", async () => {
    const cookies = await signInTo("capture-check");
    const capture = captureClient({ baseUrl: localBackendUrl });
    const { key } = await capture.makeKey({}, { headers: { Cookie: cookies } });

    await capture.capture(
      { title: "Buy milk" },
      { headers: { Authorization: `Bearer ${key}`, Cookie: cookies } },
    );

    const { items } = await seenIn("capture-check", await memberIdWith(cookies));
    expect([...items.values()].map(({ title }) => title)).toContain("Buy milk");
  });

  it("finds and removes the capture key in the household the session is in", async () => {
    const cookies = await signInTo("capture-check");
    const capture = captureClient({ baseUrl: localBackendUrl });
    const withCookies = { headers: { Cookie: cookies } };
    const { key } = await capture.makeKey({}, withCookies);

    const made = await capture.getKey({}, withCookies);
    await capture.removeKey({}, withCookies);
    const removed = await capture.getKey({}, withCookies);
    const captured = capture.capture(
      { title: "Buy milk" },
      { headers: { Authorization: `Bearer ${key}`, Cookie: cookies } },
    );

    expect(made.exists).toBe(true);
    expect(removed.exists).toBe(false);
    await expect(captured).rejects.toMatchObject({ code: Code.Unauthenticated });
  });

  it("takes a member off the allowlist of the household `household` names only", async () => {
    const leaving = await signInTo("leaving-check");
    const staying = await signInTo("staying-check");

    const removed = await requestBackend(
      `${localBackendUrl}/auth/dev/remove-from-allowlist?email=member@example.com&household=leaving-check`,
      { method: "POST" },
    );

    expect(removed.status).toBe(204);
    await expect(sessionWith(leaving)).rejects.toMatchObject({ rawMessage: "Nobody is signed in" });
    expect((await sessionWith(staying)).member?.name).toBe("member");
  });

  it("takes a member offline in the household `household` names only", async () => {
    const offline = await signInTo("offline-check");
    const online = await signInTo("online-check");

    const taken = await requestBackend(
      `${localBackendUrl}/auth/dev/take-offline?email=member@example.com&seconds=30&household=offline-check`,
      { method: "POST" },
    );

    expect(taken.status).toBe(204);
    expect((await connectWith(offline)).status).toBe(503);
    expect((await connectWith(online)).status).toBe(101);
  });

  it("shows on the fake Google Calendar's page only the calendars the household made", async () => {
    const { cookies, returned } = await connectGoogleIn("calendar-check");

    const page = `${localBackendUrl}/auth/dev/google/calendar`;
    const itsPage = await (await requestBackend(page, { headers: { Cookie: cookies } })).text();
    const named = await (await requestBackend(`${page}?household=calendar-check`)).text();
    const theOnes = await (await requestBackend(page)).text();

    expect(locationOf(returned).toString()).toBe(`${localBackendUrl}/new/settings`);
    expect(itsPage).toContain("Foyer (dev:member@example.com)");
    expect(named).toContain("Foyer (dev:member@example.com)");
    expect(theOnes).not.toContain("Foyer (dev:member@example.com)");
  });

  it("stops accepting an account's access only in the household whose fake Google page asks", async () => {
    await connectGoogleIn("revoking-check");
    await connectGoogleIn("keeping-check");

    await requestBackend(`${localBackendUrl}/auth/dev/google/calendar?household=revoking-check`, {
      method: "POST",
      body: new URLSearchParams({ action: "stop-accepting-access", account: memberAccount }),
    });

    expect(fakeGoogle.hasAccess(memberAccount, "revoking-check")).toBe(false);
    expect(fakeGoogle.hasAccess(memberAccount, "keeping-check")).toBe(true);
  });
});

describe("a household's cookie, which is ignored", () => {
  it("without DEV_SIGN_IN set to 1, as on a deployed backend", async () => {
    const { token } = await signIn("member@example.com");
    const cookies = `foyer_session=${token}; foyer_household=check-1`;

    const withoutDevSignIn = { baseUrl: localBackendUrl, settings: { DEV_SIGN_IN: undefined } };
    const session = await sessionClient(withoutDevSignIn).getSession(
      {},
      { headers: { Cookie: cookies } },
    );
    const signingIn = await requestBackendWith(
      { DEV_SIGN_IN: undefined },
      `${localBackendUrl}/auth/dev?email=member@example.com&household=check-1`,
    );

    expect(session.member?.name).toBe("member");
    expect(signingIn.status).toBe(404);
  });

  it("on a backend reached from another computer", async () => {
    const { token } = await signIn("member@example.com");

    const session = await sessionClient({ baseUrl: backendUrl }).getSession(
      {},
      { headers: { Cookie: `foyer_session=${token}; foyer_household=check-1` } },
    );

    expect(session.member?.name).toBe("member");
  });
});
